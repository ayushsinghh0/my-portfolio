type ContributionDay = { date: string; count: number; level: number };

/** The past year, day by day, packed small: it is sent to every visitor along with the page. */
export type Contributions = {
  total: number;
  /** the first day, yyyy-mm-dd; the rest follow one by one */
  first: string;
  /** how many days of the first week (which starts on a Sunday) come before it */
  lead: number;
  counts: number[];
  /** each day's shade, 0 to 4, one digit a day */
  levels: string;
};

/**
 * Past-year GitHub contribution calendar. Returns null when the service is
 * unreachable, so the page simply renders without the graph.
 */
export async function getContributions(user: string): Promise<Contributions | null> {
  try {
    const res = await fetch(`https://github-contributions-api.jogruber.de/v4/${user}?y=last`, {
      next: { revalidate: 60 * 30 },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      total?: Record<string, number>;
      contributions?: ContributionDay[];
    };
    const days = data.contributions;
    if (!Array.isArray(days) || days.length === 0) return null;

    // Every column starts on a Sunday, like GitHub's own graph.
    const lead = new Date(`${days[0].date}T00:00:00Z`).getUTCDay();
    const total = data.total?.lastYear ?? days.reduce((sum, d) => sum + d.count, 0);
    return {
      total,
      first: days[0].date,
      lead,
      counts: days.map((d) => d.count),
      levels: days.map((d) => Math.min(4, Math.max(0, d.level))).join(""),
    };
  } catch {
    return null;
  }
}
