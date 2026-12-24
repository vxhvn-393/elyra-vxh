/*
 * REPORT · what the client receives.
 * This module turns the analysis findings into a readable Markdown report.
 * The format is now more precise:
 *   1. A short verdict (one‑line summary) that includes the key numeric outcome.
 *   2. Bullet points where each line contains a number and its meaning.
 *   3. For every bullet point an evidence line is shown directly after it.
 *
 * Example output:
 *   ## Signal: LONG BTC (expected +5.2%)
 *   - Entry: 28,450 USD (target 30,000 USD, stop 27,800 USD)
 *   Evidence: https://api.hyperliquid.xyz/info?... (candle data)
 *   - Funding rate: 0.012% (last 24 h)
 *   Evidence: https://api.hyperliquid.xyz/info?... (funding data)
 */
export type Findings = {
  // Short headline that already contains the main numeric verdict, e.g.
  // "Signal: LONG BTC (expected +5.2%)"
  title: string;
  // Each bullet point should be a concise statement that includes a number.
  points: string[];
  // Evidence URLs that correspond one‑to‑one with the points array.
  // The i‑th evidence explains the i‑th point.
  evidence: string[];
  // Optional raw data for debugging or further processing
  data?: unknown;
};

/**
 * Render a Findings object as Markdown.
 * The output starts with a level‑2 heading (the verdict), then a blank line,
 * then for each point a bullet line followed by an "Evidence:" line that
 * references the matching URL.  This guarantees that every claim has a source.
 */
export function render(f: Findings): string {
  const header = `## ${f.title}`;
  // Ensure points and evidence arrays have the same length; otherwise throw.
  if (f.points.length !== f.evidence.length) {
    throw new Error(
      `Mismatched findings: ${f.points.length} points but ${f.evidence.length} evidence entries`
    );
  }
  const body = f.points
    .map((p, i) => {
      const ev = f.evidence[i];
      return `- ${p}\nEvidence: ${ev}`;
    })
    .join("\n");
  return [header, "", body].join("\n");
}
