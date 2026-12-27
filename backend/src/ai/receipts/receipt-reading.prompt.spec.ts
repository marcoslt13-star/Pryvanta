import {
  numberCategories,
  receiptSystemPrompt,
} from "./receipt-reading.prompt";

describe("receipt prompt categories", () => {
  const categories = [
    { id: "6f1c2a4e-0000-4000-8000-000000000001", name: "Food" },
    { id: "6f1c2a4e-0000-4000-8000-000000000002", name: "School" },
  ];

  it("sends numbers instead of ids", () => {
    const prompt = receiptSystemPrompt(numberCategories(categories).numbered);
    expect(prompt).toContain("1 Food\n2 School");
    expect(prompt).not.toContain(categories[0].id);
  });

  it("turns the answered number back into the category", () => {
    const { idOf } = numberCategories(categories);
    expect(idOf("2")).toBe(categories[1].id);
    expect(idOf("9")).toBeNull();
    expect(idOf(null)).toBeNull();
  });
});
