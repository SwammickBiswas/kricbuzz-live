const CSS =
  ".card {\n  display: block;\n  margin: 14px 24px;\n  padding: 16px 18px;\n  border: 1px solid var(--line);\n  border-radius: 12px;\n  background: var(--bg);\n  color: var(--ink);\n  min-width: 0;\n}\n.heading {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  margin: 0 0 10px;\n  font-size: 14px;\n  font-weight: 700;\n  letter-spacing: -0.2px;\n  color: var(--accent);\n}\n.heading svg {\n  width: 17px;\n  height: 17px;\n  flex: 0 0 17px;\n}\n.list {\n  margin: 0;\n  padding-inline-start: 20px;\n  font-size: 13px;\n  line-height: 1.6;\n}\n.list li {\n  padding-inline-start: 4px;\n  margin: 0;\n  overflow-wrap: anywhere;\n}\n.list li + li {\n  margin-top: 7px;\n}\n.list li::marker {\n  color: var(--accent);\n  font-weight: 700;\n}\n@media (max-width: 560px) {\n  .card {\n    margin: 12px 14px;\n    padding: 12px 14px;\n  }\n  .list {\n    padding-inline-start: 17px;\n  }\n}\n";
const fs = require("node:fs");
const path = require("node:path");
const file = path.resolve("web/app/components/commentary.tsx");
const css = path.resolve("web/app/components/innings-highlights.module.css");
try {
  const old = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  if (old.includes("./innings-highlights.module.css")) {
    console.log("Highlights styling already installed.");
  } else {
    const pattern =
      /<section\s+key=\{report\.seq\}\s+aria-label=\{\s*"Innings "\s*\+\s*report\.innings\s*\+\s*" highlights"\s*\}\s+(?:className="kr-innings-highlights"|style=\{\{\s*padding:\s*"14px 0",\s*borderBottom:\s*"1px solid var\(--border, #d9e0de\)"\s*\}\})\s*>\s*<b>Innings \{report\.innings\} highlights<\/b>\s*<ol style=\{\{\s*margin:\s*"8px 0 0",\s*paddingInlineStart:\s*22\s*\}\}>\s*\{report\.highlights\.map\(\(highlight: string, index: number\) => \(\s*<li key=\{index\} style=\{\{\s*margin:\s*"5px 0"\s*\}\}>\{playerText\(highlight\)\}<\/li>\s*\)\)\}\s*<\/ol>\s*<\/section>/;
    if (!pattern.test(old))
      throw Error("Unexpected innings highlights markup. No files changed.");
    if (fs.existsSync(css) && fs.readFileSync(css, "utf8") !== CSS)
      throw Error(
        "CSS module already exists with different contents. No files changed.",
      );
    const next = old
      .replace(
        pattern,
        `<section key={report.seq} aria-label={"Innings " + report.innings + " highlights"} className={highlightStyles.card}>
            <h3 className={highlightStyles.heading}><Sparkles aria-hidden="true" /> Innings {report.innings} highlights</h3>
            <ol className={highlightStyles.list}>
              {report.highlights.map((highlight: string, index: number) => (
                <li key={index}>{playerText(highlight)}</li>
              ))}
            </ol>
          </section>`,
      )
      .replace(
        /("use client";\s*)/,
        '$1import highlightStyles from "./innings-highlights.module.css";\n',
      );
    if (!next.includes("import highlightStyles"))
      throw Error("Unexpected client directive. No files changed.");
    fs.writeFileSync(css, CSS);
    fs.writeFileSync(file, next);
    console.log("Updated only innings highlights styling and markup.");
  }
} catch (e) {
  console.error("Installation stopped: " + e.message);
  process.exitCode = 1;
}
