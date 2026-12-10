import { useEffect, useState } from "react";
import { GearKeySchema, SpellKeySchema } from "@dnd/shared";
import counts from "../reference-data/counts.json";
import Brand from "./Brand";
import RichText from "./RichText";

type Category = keyof typeof counts;
interface Entry {
  id: string;
  name: string;
  subtitle: string;
  facts: string[];
  text: string[];
  features?: { id: string; name: string; level: number; text: string[] }[];
}

const loadCategory: Record<Category, () => Promise<{ default: Entry[] }>> = {
  spells: () => import("../reference-data/spells.json"),
  equipment: () => import("../reference-data/equipment.json"),
  magicItems: () => import("../reference-data/magicItems.json"),
  ancestry: () => import("../reference-data/ancestry.json"),
  classes: () => import("../reference-data/classes.json"),
  backgrounds: () => import("../reference-data/backgrounds.json"),
};

const categories: Record<Category, string> = {
  spells: "Spells",
  equipment: "Equipment",
  magicItems: "Magic items",
  ancestry: "Ancestries",
  classes: "Classes",
  backgrounds: "Backgrounds",
};
const pageSize = 25;

function coverage(category: Category, id: string): string {
  if (category === "spells" && SpellKeySchema.safeParse(id.replaceAll("-", "_")).success) return "Partial engine support";
  if (category === "equipment" && GearKeySchema.safeParse(id.replaceAll("-", "_")).success) return "Equippable";
  if (category === "magicItems" && id === "potion-of-healing-common") return "Usable in play";
  if (category === "classes" || category === "ancestry") return "Available in character builder";
  return "Reference only";
}

function ReferenceText({ paragraphs }: { paragraphs: string[] }) {
  const lines = paragraphs.flatMap((paragraph) => paragraph.split("\n"));
  const groups: { table: boolean; lines: string[] }[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    const table = trimmed.startsWith("|") && trimmed.endsWith("|");
    const previous = groups.at(-1);
    if (table && previous?.table) previous.lines.push(trimmed);
    else groups.push({ table, lines: [trimmed] });
  }
  return groups.map(({ table, lines }, index) => {
    if (!table) return <RichText key={index} text={lines[0]} />;
    const rows = lines.map((line) => line.slice(1, -1).split("|").map((cell) => cell.trim()));
    const divider = rows[1]?.every((cell) => /^:?-+:?$/.test(cell));
    return (
      <div className="reference-table" key={index}>
        <table>
          {divider && <thead><tr>{rows[0].map((cell, column) => <th key={column} scope="col">{cell}</th>)}</tr></thead>}
          <tbody>
            {(divider ? rows.slice(2) : rows).map((row, rowIndex) => (
              <tr key={rowIndex}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  });
}

function ReferenceEntry({ entry, category }: { entry: Entry; category: Category }) {
  return (
    <details className="reference-entry">
      <summary>
        <strong>{entry.name}</strong>
        <span className="muted small"> · {entry.subtitle} · {coverage(category, entry.id)}</span>
      </summary>
      {entry.facts.length > 0 && <ul>{entry.facts.map((fact, index) => <li key={index}>{fact}</li>)}</ul>}
      <ReferenceText paragraphs={entry.text} />
      {entry.features && (
        <details>
          <summary>Class and subclass features by level</summary>
          {entry.features.map((feature) => (
            <div key={feature.id}>
              <h4>Level {feature.level} · {feature.name}</h4>
              <ReferenceText paragraphs={feature.text} />
            </div>
          ))}
        </details>
      )}
    </details>
  );
}

export default function RulesReference() {
  const [category, setCategory] = useState<Category>("spells");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [result, setResult] = useState<{ category: Category; entries: Entry[] | null }>();
  useEffect(() => {
    let current = true;
    void loadCategory[category]().then(
      ({ default: entries }) => { if (current) setResult({ category, entries }); },
      () => { if (current) setResult({ category, entries: null }); },
    );
    return () => { current = false; };
  }, [category]);

  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const entries = result?.category === category ? result.entries : undefined;
  const matches = (entries ?? []).filter((item) => {
    const searchable = [item.name, item.subtitle, ...item.facts].join(" ").toLocaleLowerCase();
    return terms.every((term) => searchable.includes(term));
  });

  return (
    <div className="page">
      <header className="topbar">
        <Brand compact />
        <a className="ghost-button" href="#/">Home</a>
      </header>
      <main className="reference-main">
        <h1>D&D rules reference</h1>
        <p className="muted">System Reference Document 5.1 · 2014 rules. Entries show whether the game can use them.</p>
        <div className="field-grid">
          <label className="field">
            <span>Category</span>
            <select value={category} onChange={(event) => {
              setCategory(event.target.value as Category);
              setLimit(pageSize);
            }}>
              {(Object.keys(categories) as Category[]).map((key) => (
                <option key={key} value={key}>{categories[key]} ({counts[key]})</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Search {categories[category].toLowerCase()}</span>
            <input type="search" value={query} onChange={(event) => {
              setQuery(event.target.value);
              setLimit(pageSize);
            }} />
          </label>
        </div>
        <p className="muted small" role="status">
          {entries === undefined ? "Loading entries…" : entries === null ? "Could not load this category. Reload the page to retry."
            : matches.length === 0 ? "No matching entries." : `Showing ${Math.min(limit, matches.length)} of ${matches.length} entries`}
        </p>
        {matches.slice(0, limit).map((entry) => <ReferenceEntry key={`${category}:${entry.id}`} category={category} entry={entry} />)}
        {matches.length > limit && (
          <button type="button" className="ghost-button" onClick={() => setLimit(limit + pageSize)}>Show more</button>
        )}
        <footer className="muted small">
          <p>
            This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of
            the Coast LLC and available at <a href="https://dnd.wizards.com/resources/systems-reference-document">the Systems Reference Document page</a>.
            The SRD 5.1 is licensed under the <a href="https://creativecommons.org/licenses/by/4.0/legalcode">Creative Commons Attribution 4.0 International License</a>.
          </p>
          <p>Reference entries have been reformatted and annotated with Lorekeeper’s game support. <a href="/srd-5.1-notices.txt">Source notices</a></p>
        </footer>
      </main>
    </div>
  );
}
