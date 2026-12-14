import { useEffect, useMemo, useState } from "react";
import { coverage, TRACKED_ITEM_COVERAGE, WIKI_CATEGORIES, WIKI_COUNTS, WIKI_SECTIONS, wikiUrl, type WikiCategory, type WikiEntry } from "../rules-wiki";
import Brand from "./Brand";
import ThemeSelect from "./ThemeSelect";
import RichText from "./RichText";

const pageSize = 25;
const byName = new Intl.Collator("en", { numeric: true }).compare;
const normalize = (text: string) => text.toLowerCase().replace(/\p{Pd}/gu, " ").replace(/\s+/g, " ").trim();

function ReferenceText({ paragraphs }: { paragraphs: string[] }) {
  const groups: { kind: "table" | "bullet" | "numbered" | "heading" | "text"; lines: string[] }[] = [];
  for (const line of paragraphs.flatMap((paragraph) => paragraph.split("\n"))) {
    const trimmed = line.trim();
    const kind = trimmed.startsWith("|") && trimmed.endsWith("|") ? "table"
      : /^[-*+] /.test(trimmed) ? "bullet"
      : /^\d+\.\s/.test(trimmed) ? "numbered"
      : /^#{1,6} /.test(trimmed) ? "heading" : "text";
    const previous = groups.at(-1);
    if (!trimmed) {
      if (previous?.lines.length) groups.push({ kind: "text", lines: [] });
    } else if (kind !== "text" && kind !== "heading" && previous?.kind === kind) {
      previous.lines.push(trimmed);
    } else {
      groups.push({ kind, lines: [trimmed] });
    }
  }
  return groups.map(({ kind, lines }, index) => {
    if (lines.length === 0) return null;
    if (kind === "text") return <RichText key={index} text={lines[0]} />;
    if (kind === "heading") return <h3 key={index}>{lines[0].replace(/^#+ /, "")}</h3>;
    if (kind === "bullet" || kind === "numbered") {
      const List = kind === "numbered" ? "ol" : "ul";
      return <List key={index}>{lines.map((line, item) => (
        <li key={item}><RichText text={line.replace(/^([-*+]|\d+\.)\s+/, "")} /></li>
      ))}</List>;
    }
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

type CatalogEntry = { category: WikiCategory; entry: WikiEntry };

function WikiBrowse({ category, initial }: { category?: WikiCategory; initial: URLSearchParams }) {
  const section = category ? WIKI_SECTIONS[category] : undefined;
  const facets = section?.facets ?? [];
  const canFilterSupport = category === "spells" || category === "monsters" || category === "equipment" || category === "magicItems";
  const [query, setQuery] = useState(initial.get("q") ?? "");
  const [filters, setFilters] = useState<Record<string, string>>(() => {
    const keys = facets.map(({ key }) => key);
    if (canFilterSupport) keys.push("support");
    return Object.fromEntries(keys.map((key) => [key, initial.get(key) ?? ""]));
  });
  const [limit, setLimit] = useState(pageSize);
  const [catalog, setCatalog] = useState<CatalogEntry[] | null>();
  const phrase = normalize(query);
  const load = Boolean(category || phrase);

  useEffect(() => {
    if (!load) return;
    let current = true;
    const sections = category ? [category] : WIKI_CATEGORIES;
    void Promise.all(sections.map(async (key) => {
      const { default: entries } = await WIKI_SECTIONS[key].load();
      return entries.map((entry) => ({ category: key, entry }));
    })).then(
      (groups) => { if (current) setCatalog(groups.flat()); },
      () => { if (current) setCatalog(null); },
    );
    return () => { current = false; };
  }, [category, load]);

  const index = useMemo(() => (catalog ?? []).map(({ category, entry }) => {
    const label = coverage(category, entry.id);
    return {
      entry, category, label,
      name: normalize(entry.name),
      body: normalize([
        entry.name, entry.subtitle, ...entry.facts, ...entry.text,
        ...Object.values(entry.facets).flat(),
        ...(entry.features ?? []).flatMap(({ name, text }) => [name, ...text]),
      ].join(" ")),
      support: label === TRACKED_ITEM_COVERAGE ? "tracked" : label === "Reference only" ? "reference" : "playable",
    };
  }), [catalog]);
  const terms = phrase ? phrase.split(" ") : [];
  const matches = index.filter(({ entry, body, support }) =>
    terms.every((term) => body.includes(term)) &&
    (!filters.support || support === filters.support) &&
    facets.every(({ key }) => !filters[key] || entry.facets[key]?.includes(filters[key])),
  );
  if (phrase) {
    const rank = (name: string) => name === phrase ? 0 : name.startsWith(phrase) ? 1
      : terms.every((term) => name.includes(term)) ? 2 : 3;
    matches.sort((a, b) => rank(a.name) - rank(b.name) || byName(a.entry.name, b.entry.name));
  }

  const searchParams = (text: string, selections: Record<string, string>) => {
    const params = new URLSearchParams();
    if (text.trim()) params.set("q", text);
    for (const [key, value] of Object.entries(selections)) {
      if (value) params.set(key, value);
    }
    return params;
  };
  const update = (text: string, selections: Record<string, string>) => {
    setQuery(text);
    setFilters(selections);
    setLimit(pageSize);
    const params = searchParams(text, selections);
    window.history.replaceState(window.history.state, "", `${wikiUrl(category)}${params.size ? `?${params}` : ""}`);
  };
  const detailParams = searchParams(query, filters);
  if (!category) detailParams.set("from", "all");

  return (
    <>
      <h1>{section?.title ?? "D&D rules wiki"}</h1>
      <p className="muted">{section?.description ?? "Look up SRD 5.1 (2014) rules, spells, monsters, equipment, classes, and ancestry traits."}</p>
      <label className="field wiki-search">
        <span>{section ? `Search ${section.title.toLowerCase()}` : "Search the wiki"}</span>
        <input type="search" value={query} onChange={(event) => update(event.target.value, filters)}
          placeholder={section ? "Search names and rules text" : "Try Fireball, finesse, or opportunity attack"} />
      </label>
      {category && catalog && (facets.length > 0 || canFilterSupport) && (
        <fieldset className="wiki-filters">
          <legend>Filters</legend>
          {facets.map(({ key, label, format, order }) => {
            const values = [...new Set(catalog.flatMap(({ entry }) => entry.facets[key] ?? []))].sort(byName);
            const options = order ? [...order.filter((value) => values.includes(value)), ...values.filter((value) => !order.includes(value))] : values;
            return (
              <label className="field" key={key}>
                <span>{label}</span>
                <select value={filters[key] ?? ""} onChange={(event) => update(query, { ...filters, [key]: event.target.value })}>
                  <option value="">Any</option>
                  {options.map((value) => <option key={value} value={value}>{format?.(value) ?? value}</option>)}
                </select>
              </label>
            );
          })}
          {canFilterSupport && (
            <label className="field">
              <span>Game support</span>
              <select value={filters.support ?? ""} onChange={(event) => update(query, { ...filters, support: event.target.value })}>
                <option value="">Any</option>
                 <option value="playable">Has rules automation</option>
                 {(category === "equipment" || category === "magicItems") && <option value="tracked">Tracked inventory</option>}
                <option value="reference">Reference only</option>
              </select>
            </label>
          )}
          {(phrase || Object.values(filters).some(Boolean)) && (
            <button type="button" className="ghost-button" onClick={() => update("", {})}>Clear search and filters</button>
          )}
        </fieldset>
      )}
      {!load ? (
        <ul className="wiki-sections">
          {WIKI_CATEGORIES.map((key) => (
            <li key={key}>
              <a href={wikiUrl(key)}>
                <strong>{WIKI_SECTIONS[key].title}</strong>
                <span className="muted small">{WIKI_COUNTS[key]} {WIKI_COUNTS[key] === 1 ? "entry" : "entries"} · {WIKI_SECTIONS[key].description}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <p className="muted small" role="status">
            {catalog === undefined ? "Loading entries…" : catalog === null ? "Could not load entries. Reload the page to retry."
              : matches.length === 0 ? "No matching entries." : `Showing ${Math.min(limit, matches.length)} of ${matches.length} entries`}
          </p>
          <ul className="wiki-results">
            {matches.slice(0, limit).map(({ entry, category: group, label }) => (
              <li key={`${group}:${entry.id}`}>
                <a href={`${wikiUrl(group, entry.id)}${detailParams.size ? `?${detailParams}` : ""}`}>
                  <strong>{entry.name}</strong>
                  <span className="muted small">{!category && `${WIKI_SECTIONS[group].title} · `}{entry.subtitle} · {label}</span>
                </a>
              </li>
            ))}
          </ul>
          {matches.length > limit && (
            <button type="button" className="ghost-button" onClick={() => setLimit(limit + pageSize)}>Show more</button>
          )}
        </>
      )}
    </>
  );
}

function WikiArticle({ category, id, params }: { category: WikiCategory; id: string; params: URLSearchParams }) {
  const [entry, setEntry] = useState<WikiEntry | null>();
  const [failed, setFailed] = useState(false);
  const back = wikiUrl(params.get("from") === "all" ? undefined : category);
  const browseParams = new URLSearchParams(params);
  browseParams.delete("from");
  useEffect(() => {
    let current = true;
    void WIKI_SECTIONS[category].load().then(
      ({ default: entries }) => { if (current) setEntry(entries.find((candidate) => candidate.id === id) ?? null); },
      () => { if (current) setFailed(true); },
    );
    return () => { current = false; };
  }, [category, id]);
  if (failed) return <p role="status">Could not load this entry. Reload the page to retry.</p>;
  if (entry === undefined) return <p role="status">Loading entry…</p>;
  if (entry === null) return <h1>Wiki entry not found</h1>;
  return (
    <article className="wiki-article">
      <a href={`${back}${browseParams.size ? `?${browseParams}` : ""}`}>← Back to results</a>
      <h1>{entry.name}</h1>
      <p className="muted">{entry.subtitle} · {coverage(category, entry.id)}</p>
      {entry.facts.length > 0 && <ul className="wiki-facts">{entry.facts.map((fact, index) => <li key={index}>{fact}</li>)}</ul>}
      <ReferenceText paragraphs={entry.text} />
      {entry.features && (
        <section aria-label="Class and subclass features">
          <h2>Class and subclass features</h2>
          {entry.features.map((feature) => (
            <details key={feature.id}>
              <summary>Level {feature.level} · {feature.name}</summary>
              <ReferenceText paragraphs={feature.text} />
            </details>
          ))}
        </section>
      )}
    </article>
  );
}

export default function RulesReference({ hash }: { hash: string }) {
  const [path, search] = hash.split("?", 2);
  const [, , slug, id, extra] = path.split("/");
  const params = new URLSearchParams(search);
  const category = WIKI_CATEGORIES.find((key) => WIKI_SECTIONS[key].slug === slug);
  const unknownPage = Boolean(extra || (slug && !category));
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="page">
      <header className="topbar">
        <Brand compact />
        <div className="topbar-actions">
          <ThemeSelect />
          <a className="ghost-button" href="#/">Home</a>
        </div>
      </header>
      <main className="reference-main">
        <nav aria-label="Wiki sections" className="wiki-nav">
          <a href={wikiUrl()} aria-current={!slug ? "page" : undefined}>Wiki home</a>
          {WIKI_CATEGORIES.map((key) => (
            <a key={key} href={wikiUrl(key)} aria-current={category === key && !id ? "page" : undefined}>{WIKI_SECTIONS[key].title}</a>
          ))}
        </nav>
        {unknownPage ? <h1>Wiki page not found</h1>
          : category && id ? <WikiArticle category={category} id={id} params={params} />
            : <WikiBrowse category={category} initial={params} />}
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
