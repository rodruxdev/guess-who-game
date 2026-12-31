import type { Table } from "./texts/types";

/**
 * On a phone, each row is a block, and each cell starts with the name of its column. Some browsers forget what a table
 * is when its style changes, so the roles are written.
 */
export function FactTable({ name, table: { columns, rows } }: { name: string; table: Table }) {
  return (
    <table role="table" aria-label={name} className="w-full table-fixed border-collapse max-sm:block">
      <thead role="rowgroup" className="max-sm:sr-only">
        <tr role="row" className="border-b-2 border-edge">
          {columns.map((column) => (
            <th key={column} role="columnheader" scope="col" className="py-2 pr-5 text-left font-semibold">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="max-sm:block">
        {rows.map(([what, ...cells]) => (
          <tr key={what} role="row" className="break-inside-avoid border-b border-line max-sm:block max-sm:py-3">
            <th role="rowheader" scope="row" className="text-left align-top font-semibold max-sm:block sm:py-2.5 sm:pr-5">
              {what}
            </th>
            {cells.map((text, i) => (
              <td key={columns[i + 1]} role="cell" className="align-top max-sm:mt-1 max-sm:block sm:py-2.5 sm:pr-5">
                {/* A screen reader already says the name of the column. */}
                <span aria-hidden="true" className="text-muted sm:hidden">
                  {columns[i + 1]}:{" "}
                </span>
                {text}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
