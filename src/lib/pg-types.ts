// OIDs de tipos array de Postgres. postgres.js necesita el tipo explícito en
// sql.array(): en la primera consulta de una conexión nueva todavía no cargó
// los tipos y mandaría el array como texto plano ("a,b"), que Postgres rechaza.
export const PG_TEXT_ARRAY = 1009;
export const PG_INT4_ARRAY = 1007;
export const PG_INT8_ARRAY = 1016;
export const PG_UUID_ARRAY = 2951;
