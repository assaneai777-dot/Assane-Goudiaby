import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/netlify-db";
import * as schema from "../db/schema.ts";

const connect = () => drizzle({ schema });
let database: ReturnType<typeof connect> | undefined;

export function getDatabase() {
  return database ??= connect();
}

type Parameter = string | number | boolean | null;
type Row = Record<string, unknown>;

async function query<RowType extends Row>(statement: string, parameters: Parameter[]) {
  const fragments = statement.split(/('(?:[^']|'')*')/g);
  let parameterIndex = 0;
  const chunks = fragments.flatMap((fragment, fragmentIndex) => {
    if (fragmentIndex % 2 !== 0) return [sql.raw(fragment)];
    return fragment.split("?").flatMap((part, partIndex) =>
      partIndex === 0 ? [sql.raw(part)] : [sql`${parameters[parameterIndex++]}`, sql.raw(part)]
    );
  });
  if (parameterIndex !== parameters.length) throw new Error("Nombre de paramètres SQL incorrect.");
  return getDatabase().execute<RowType>(sql.join(chunks));
}

export const db = {
  async all<RowType extends Row = Row>(statement: string, ...parameters: Parameter[]) {
    return (await query<RowType>(statement, parameters)).rows as RowType[];
  },
  async get<RowType extends Row = Row>(statement: string, ...parameters: Parameter[]) {
    return (await query<RowType>(statement, parameters)).rows[0] as RowType | undefined;
  },
  async run(statement: string, ...parameters: Parameter[]) {
    await query(statement, parameters);
  },
  async insert(statement: string, ...parameters: Parameter[]) {
    const { rows } = await query<{ id: number }>(statement, parameters);
    if (!rows[0]) throw new Error("L’enregistrement n’a pas été créé.");
    return rows[0].id;
  },
};
