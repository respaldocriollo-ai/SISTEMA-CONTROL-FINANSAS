import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { authenticatedUser } from "./identity/routes.ts";

const ids = /^[A-Za-z0-9_-]{1,128}$/;
type Template = { key: string; kind: "income" | "expense"; es: string; en: string };

const household: Template[] = [
  { key: "salary", kind: "income", es: "Sueldo", en: "Salary" },
  { key: "side-income", kind: "income", es: "Ingresos adicionales", en: "Additional income" },
  { key: "benefits", kind: "income", es: "Beneficios y ayudas", en: "Benefits and assistance" },
  { key: "refunds", kind: "income", es: "Reembolsos", en: "Refunds" },
  { key: "housing", kind: "expense", es: "Vivienda y alquiler", en: "Housing and rent" },
  { key: "utilities", kind: "expense", es: "Servicios básicos", en: "Utilities" },
  { key: "groceries", kind: "expense", es: "Alimentación y supermercado", en: "Food and groceries" },
  { key: "transport", kind: "expense", es: "Transporte", en: "Transportation" },
  { key: "healthcare", kind: "expense", es: "Salud y atención médica", en: "Healthcare" },
  { key: "health-insurance", kind: "expense", es: "Seguro de salud", en: "Health insurance" },
  { key: "education", kind: "expense", es: "Educación escolar", en: "School education" },
  { key: "education-programs", kind: "expense", es: "Programas y materiales educativos", en: "Education programs and materials" },
  { key: "sports", kind: "expense", es: "Deporte y actividades", en: "Sports and activities" },
  { key: "clothing", kind: "expense", es: "Ropa", en: "Clothing" },
  { key: "personal-care", kind: "expense", es: "Cuidado personal", en: "Personal care" },
  { key: "childcare", kind: "expense", es: "Cuidado de hijos", en: "Childcare" },
  { key: "subscriptions", kind: "expense", es: "Suscripciones", en: "Subscriptions" },
  { key: "recreation", kind: "expense", es: "Recreación", en: "Recreation" },
  { key: "debt-payments", kind: "expense", es: "Cuotas de deudas", en: "Debt payments" },
  { key: "other-expense", kind: "expense", es: "Otros gastos", en: "Other expenses" },
];

const project: Template[] = [
  { key: "sales", kind: "income", es: "Ventas", en: "Sales" },
  { key: "services", kind: "income", es: "Servicios", en: "Services" },
  { key: "other-income", kind: "income", es: "Otros ingresos", en: "Other income" },
  { key: "supplies-materials", kind: "expense", es: "Insumos y materiales", en: "Supplies and materials" },
  { key: "staff-pay", kind: "expense", es: "Personal", en: "Staff" },
  { key: "rent", kind: "expense", es: "Arriendo", en: "Rent" },
  { key: "utilities", kind: "expense", es: "Servicios básicos", en: "Utilities" },
  { key: "cleaning", kind: "expense", es: "Limpieza", en: "Cleaning" },
  { key: "marketing", kind: "expense", es: "Publicidad y marketing", en: "Advertising and marketing" },
  { key: "professional-services", kind: "expense", es: "Servicios profesionales", en: "Professional services" },
  { key: "taxes-permits", kind: "expense", es: "Impuestos y permisos", en: "Taxes and permits" },
  { key: "transport", kind: "expense", es: "Transporte", en: "Transportation" },
  { key: "maintenance", kind: "expense", es: "Mantenimiento", en: "Maintenance" },
  { key: "payment-fees", kind: "expense", es: "Comisiones de pago", en: "Payment fees" },
  { key: "software", kind: "expense", es: "Software y herramientas", en: "Software and tools" },
  { key: "insurance", kind: "expense", es: "Seguros", en: "Insurance" },
  { key: "training", kind: "expense", es: "Capacitación", en: "Training" },
  { key: "other-expense", kind: "expense", es: "Otros gastos", en: "Other expenses" },
];

type TemplateBook = { familyId: string; id: string; kind: "household" | "project"; role: string };

export async function categoryTemplatesRoute(request: Request, db: Database, headers: Headers): Promise<Response | undefined> {
  const url = new URL(request.url);
  const path = /^\/api\/v1\/books\/([A-Za-z0-9_-]{1,128})\/category-templates$/.exec(url.pathname);
  if (!path) return;
  const bookId = path[1];
  const familyId = url.searchParams.get("familyId") ?? "";
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
  const error = (code: string, status: number) => json({ code, requestId: headers.get("x-request-id") }, status);
  if (!ids.test(familyId)) return error("INVALID_INPUT", 400);
  const actor = await authenticatedUser(request, db);
  if (!actor) return error("AUTH_REQUIRED", 401);
  const book = await db.prepare(`SELECT book.family_id AS familyId, book.id, book.kind, member.role
    FROM books book JOIN family_memberships member ON member.family_id = book.family_id
    WHERE book.family_id = ? AND book.id = ? AND book.archived_at IS NULL
      AND member.user_id = ? AND member.revoked_at IS NULL AND member.role IN ('owner','administrator')`)
    .bind(familyId, bookId, actor.id).first<TemplateBook>();
  if (!book || (book.kind !== "household" && book.kind !== "project")) return error("NOT_FOUND", 404);
  const locale = url.searchParams.get("locale") === "en" ? "en" : "es";
  const available = book.kind === "household" ? household : project;

  if (request.method === "GET") {
    const { results } = await db.prepare(`SELECT id, name, kind, template_key AS templateKey, archived_at AS archivedAt
      FROM ledger_accounts WHERE family_id = ? AND book_id = ? ORDER BY id`)
      .bind(familyId, bookId).all<{ id: string; name: string; kind: string; templateKey: string | null; archivedAt: number | null }>();
    const byKey = new Map(results.filter(account => account.templateKey).map(account => [account.templateKey!, account]));
    const byName = new Map(results.map(account => [account.kind + ":" + account.name.toLocaleLowerCase(locale), account]));
    return json({ bookKind: book.kind, templates: available.map(template => {
      const aliases = [template.es, template.en].map(name => template.kind + ":" + name.toLocaleLowerCase(locale));
      const existing = byKey.get(template.key) ?? aliases.map(alias => byName.get(alias)).find(Boolean);
      return { key: template.key, kind: template.kind, name: template[locale], included: Boolean(existing),
        archivedAt: existing?.archivedAt ?? null };
    }) });
  }
  if (request.method !== "POST") return error("METHOD_NOT_ALLOWED", 405);
  if (request.headers.get("origin") !== url.origin) return error("ORIGIN_REQUIRED", 403);
  const input = await readJsonObject(request);
  if (!Array.isArray(input.templateKeys) || input.templateKeys.length === 0 || input.templateKeys.length > available.length ||
      input.templateKeys.some(key => typeof key !== "string") || new Set(input.templateKeys).size !== input.templateKeys.length) {
    return error("INVALID_INPUT", 400);
  }
  const selected = input.templateKeys.map(key => available.find(template => template.key === key));
  if (selected.some(template => !template)) return error("INVALID_INPUT", 400);
  const writes = selected.map(template => db.prepare(`INSERT INTO ledger_accounts
      (family_id, book_id, id, name, kind, template_key)
    SELECT book.family_id, book.id, ?, ?, ?, ? FROM books book
      JOIN family_memberships member ON member.family_id = book.family_id
    WHERE book.family_id = ? AND book.id = ? AND book.archived_at IS NULL
      AND member.user_id = ? AND member.revoked_at IS NULL AND member.role IN ('owner','administrator')
      AND NOT EXISTS (SELECT 1 FROM ledger_accounts existing WHERE existing.family_id = book.family_id
        AND existing.book_id = book.id AND existing.kind = ?
        AND (existing.name = ? COLLATE NOCASE OR existing.name = ? COLLATE NOCASE))
    ON CONFLICT(family_id, book_id, template_key) WHERE template_key IS NOT NULL DO NOTHING`)
    .bind(crypto.randomUUID(), template![locale], template!.kind, template!.key,
      familyId, bookId, actor.id, template!.kind, template!.es, template!.en));
  await db.batch(writes);

  const placeholders = selected.map(() => "?").join(",");
  const { results } = await db.prepare(`SELECT id, name, kind, template_key AS templateKey, archived_at AS archivedAt
    FROM ledger_accounts WHERE family_id = ? AND book_id = ? AND template_key IN (${placeholders}) ORDER BY template_key`)
    .bind(familyId, bookId, ...selected.map(template => template!.key))
    .all<{ id: string; name: string; kind: string; templateKey: string; archivedAt: number | null }>();
  return json({ accounts: results, includedCount: results.length });
}
