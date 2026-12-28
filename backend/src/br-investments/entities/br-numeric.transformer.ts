/** A nullable NUMERIC column read as a number; NULL stays unknown. */
export const brNumericTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};
