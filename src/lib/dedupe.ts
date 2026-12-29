export function normalizeKeyPart(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function subjectKey(parts: {
  supplier?: string | null;
  company?: string | null;
  document?: string | null;
  item?: string | null;
}): string {
  return [parts.supplier, parts.company, parts.document, parts.item].map(normalizeKeyPart).join("|");
}
