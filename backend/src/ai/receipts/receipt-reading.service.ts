import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { withScopedDb } from "../../common/db/scoped-db";
import { todayYMD } from "../../common/date-utils";
import { tr } from "../../i18n/translate";
import { Account } from "../../accounts/entities/account.entity";
import { Category } from "../../categories/entities/category.entity";
import { Payee } from "../../payees/entities/payee.entity";
import { PayeesService } from "../../payees/payees.service";
import {
  Transaction,
  TransactionStatus,
} from "../../transactions/entities/transaction.entity";
import { AiService } from "../ai.service";
import { AttachmentDto } from "../query/dto/ai-query.dto";
import { validateAttachments } from "../query/attachment-validation";
import { AiImageBlock } from "../providers/ai-provider.interface";
import { parseReceiptReading, ReceiptReading } from "./receipt-reading.parse";
import {
  numberCategories,
  receiptSystemPrompt,
} from "./receipt-reading.prompt";
import { LearnReceiptDto } from "./dto/receipt-reading.dto";

const MAX_PROMPT_CATEGORIES = 300;

export interface ReceiptReadResult extends ReceiptReading {
  payeeId: string | null;
  payeeName: string | null;
  accountId: string | null;
  /** From the payee's last entry; null and empty without one. */
  description: string | null;
  tagIds: string[];
  possibleDuplicate: boolean;
}

export type ReceiptReadResponse =
  | { ok: true; receipt: ReceiptReadResult }
  | { ok: false; reason: "unreadable" };

@Injectable()
export class ReceiptReadingService {
  private readonly logger = new Logger(ReceiptReadingService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly aiService: AiService,
    private readonly payeesService: PayeesService,
  ) {}

  /** Read the photo and propose the entry. Nothing is written. */
  async read(
    userId: string,
    attachment: AttachmentDto,
  ): Promise<ReceiptReadResponse> {
    validateAttachments([attachment]);
    if (attachment.kind !== "image") {
      throw new BadRequestException(
        tr(
          "errors.ai.receiptNotImage",
          "A receipt must be a photo (JPEG, PNG or WebP).",
        ),
      );
    }

    const categories = await this.categoryNames(userId);
    const { numbered, idOf } = numberCategories(categories);
    const response = await this.aiService.complete(
      userId,
      {
        systemPrompt: receiptSystemPrompt(numbered),
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: "Read this receipt." },
              {
                type: "image",
                mediaType: attachment.mediaType as AiImageBlock["mediaType"],
                data: attachment.data,
              },
            ],
          },
        ],
        responseFormat: "json",
        temperature: 0,
      },
      "receipt-reading",
      // The relay hands the prompt to the user's own agent without the image.
      { skipRelay: true },
    );

    const reading = parseReceiptReading(
      response.content,
      new Set(numbered.map((c) => c.id)),
      todayYMD(),
    );
    if (!reading || reading.amount === null) {
      return { ok: false, reason: "unreadable" };
    }
    const categoryId = idOf(reading.categoryId);
    return {
      ok: true,
      receipt: await this.resolve(userId, { ...reading, categoryId }),
    };
  }

  /**
   * After the user saved the entry: link the card to the account it was paid
   * from, and keep the printed shop name as an alias of the payee they chose.
   * Account and payee come from the stored row, never from the request.
   */
  async learn(userId: string, dto: LearnReceiptDto): Promise<void> {
    const saved = await withScopedDb(this.dataSource, async (m) => {
      const row = await m
        .getRepository(Transaction)
        .findOne({ where: { id: dto.transactionId, userId } });
      if (!row) return null;
      if (dto.cardLast4) {
        await this.linkCard(m, userId, row.accountId, dto.cardLast4);
      }
      const payee = row.payeeId
        ? await m
            .getRepository(Payee)
            .findOne({ where: { id: row.payeeId, userId } })
        : null;
      return { payee };
    });

    const name = dto.merchantName?.replace(/\*/g, "").trim();
    const payee = saved?.payee;
    if (!name || !payee) return;
    const known = await this.payeesService.resolveByName(userId, name);
    if (known?.id === payee.id) return;
    try {
      await this.payeesService.createAlias(userId, {
        payeeId: payee.id,
        alias: name,
      });
    } catch (error) {
      // An overlapping alias of another payee: the user's own rule wins.
      this.logger.warn(
        `Receipt alias not learned: ${error instanceof Error ? error.message : "unknown error"}`,
      );
    }
  }

  /** One card pays from one account: the latest choice replaces an earlier one. */
  private async linkCard(
    m: EntityManager,
    userId: string,
    accountId: string,
    cardLast4: string,
  ): Promise<void> {
    await m.query(
      `UPDATE accounts SET card_last_digits = array_remove(card_last_digits, $1)
        WHERE user_id = $2 AND id <> $3 AND $1 = ANY(card_last_digits)`,
      [cardLast4, userId, accountId],
    );
    await m.query(
      `UPDATE accounts
          SET card_last_digits = array_append(COALESCE(card_last_digits, '{}'), $1)
        WHERE id = $2 AND user_id = $3
          AND NOT ($1 = ANY(COALESCE(card_last_digits, '{}')))`,
      [cardLast4, accountId, userId],
    );
  }

  private async categoryNames(userId: string) {
    const rows = await withScopedDb(this.dataSource, (m) =>
      m.getRepository(Category).find({
        where: { userId },
        order: { name: "ASC" },
        take: MAX_PROMPT_CATEGORIES,
      }),
    );
    const byId = new Map(rows.map((c) => [c.id, c]));
    return rows.map((c) => {
      const parent = c.parentId ? byId.get(c.parentId) : undefined;
      return { id: c.id, name: parent ? `${parent.name}: ${c.name}` : c.name };
    });
  }

  /**
   * A known payee brings its last entry again, all but the date and the amount
   * (and the reference number, which belongs to one purchase), so a correction
   * made once holds; the card read on this receipt wins over that account.
   */
  private async resolve(
    userId: string,
    reading: ReceiptReading,
  ): Promise<ReceiptReadResult> {
    const payee = reading.merchantName
      ? await this.payeesService.resolveByName(userId, reading.merchantName)
      : null;

    return withScopedDb(this.dataSource, async (m) => {
      const accounts = m.getRepository(Account);
      const byCard = reading.cardLast4
        ? await accounts
            .createQueryBuilder("account")
            .where("account.user_id = :userId", { userId })
            .andWhere("account.is_closed = false")
            .andWhere(":card = ANY(account.card_last_digits)", {
              card: reading.cardLast4,
            })
            .getOne()
        : null;

      const last = payee
        ? await m
            .getRepository(Transaction)
            .createQueryBuilder("t")
            .innerJoin("t.account", "account", "account.is_closed = false")
            .where("t.user_id = :userId", { userId })
            .andWhere("t.payee_id = :payeeId", { payeeId: payee.id })
            .andWhere("t.status != :void", { void: TransactionStatus.VOID })
            .andWhere("t.is_transfer = false")
            .orderBy("t.transactionDate", "DESC")
            .addOrderBy("t.createdAt", "DESC")
            .limit(1)
            .getOne()
        : null;

      const tagged = last
        ? await m
            .getRepository(Transaction)
            .findOne({ where: { id: last.id, userId }, relations: ["tags"] })
        : null;

      const accountId = byCard?.id ?? last?.accountId ?? null;
      return {
        ...reading,
        payeeId: payee?.id ?? null,
        payeeName: payee?.name ?? reading.merchantName,
        categoryId:
          last?.categoryId ?? payee?.defaultCategoryId ?? reading.categoryId,
        accountId,
        description: last?.description ?? null,
        tagIds: tagged?.tags?.map((tag) => tag.id) ?? [],
        possibleDuplicate: await this.hasSameEntry(
          m,
          userId,
          accountId,
          reading,
        ),
      };
    });
  }

  private async hasSameEntry(
    m: EntityManager,
    userId: string,
    accountId: string | null,
    reading: ReceiptReading,
  ): Promise<boolean> {
    if (!accountId || !reading.date || reading.amount === null) return false;
    const signed = reading.isRefund ? reading.amount : -reading.amount;
    const count = await m
      .getRepository(Transaction)
      .createQueryBuilder("t")
      .where("t.user_id = :userId", { userId })
      .andWhere("t.account_id = :accountId", { accountId })
      .andWhere("t.transaction_date = :date", { date: reading.date })
      .andWhere("(t.amount = :signed OR t.original_amount = :signed)", {
        signed,
      })
      .andWhere("t.status != :void", { void: TransactionStatus.VOID })
      .getCount();
    return count > 0;
  }
}
