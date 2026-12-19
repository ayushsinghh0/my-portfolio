export type ContributionDay = { date: string; count: number; level: number };
export type Contributions = { total: number; weeks: ContributionDay[][] };

/**
 * Past-year GitHub contribution calendar. Returns null when the service is
 * unreachable, so the page simply renders without the graph.
 */
export async function getContributions(user: string): Promise<Contributions | null> {
  try {
    const res = await fetch(`https://github-contributions-api.jogruber.de/v4/${user}?y=last`, {
      next: { revalidate: 60 * 60 * 6 },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      total?: Record<string, number>;
      contributions?: ContributionDay[];
    };
    const days = data.contributions;
    if (!Array.isArray(days) || days.length === 0) return null;

    // Pad the first week so every column starts on Sunday, like GitHub's own graph.
    const lead = new Date(`${days[0].date}T00:00:00Z`).getUTCDay();
    const padded: (ContributionDay | null)[] = [...Array.from({ length: lead }, () => null), ...days];
    const weeks: ContributionDay[][] = [];
    for (let i = 0; i < padded.length; i += 7) {
      weeks.push(padded.slice(i, i + 7).filter((d): d is ContributionDay => d !== null));
    }
    const total = data.total?.lastYear ?? days.reduce((sum, d) => sum + d.count, 0);
    return { total, weeks };
  } catch {
    return null;
  }
}
