import type { Snapshot } from "./model.ts";
export type Period = "seen" | "day" | "week";
export function updates(board: Snapshot, seen: number, period: Period, now: number) {
	const marker = period === "seen" && seen > 0 ? seen : 0;
	const cutoff = now - (period === "week" ? 7 : 1) * 86400000;
	const rows = board.activity.filter((a, i) => (marker ? board.revision - i > marker : a.at >= cutoff));
	const partial =
		board.revision > board.activity.length &&
		(marker ? marker < board.revision - board.activity.length : rows.length === board.activity.length);
	// Deliberately omit IDs, instructions, links, legacy notes and full conversations.
	const data = rows.map((a, i) => {
		const update = board.checkins?.find(
			(u) => u.at === a.at && u.by.person === a.person && /^(Posted a check-in|Checked in for )/.test(a.what),
		);
		const decision =
			a.what === "Pinned a decision"
				? [board.decision, ...(board.decisions ?? [])].find((d) => d?.at === a.at && d.by.person === a.person)
				: undefined;
		const task = board.tasks.find((t) => t.id === a.task);
		const entry = task?.thread?.find(
			(e) => e.at === a.at && (e.kind === "question" || e.kind === "draft" || e.kind === "review"),
		);
		const detail = update?.text ?? decision?.text ?? entry?.text;
		return {
			source: i + 1,
			at: new Date(a.at).toISOString(),
			by: a.by.slice(0, 80),
			event: a.what.slice(0, 220),
			excerpt: detail && detail.length > 270 ? `${detail.slice(0, 269)}…` : detail,
		};
	});
	return { rows, partial, data, from: marker ? board.activity[rows.length]?.at : cutoff };
}
export function parseSummary(raw: string, count: number) {
	try {
		const lines: unknown = JSON.parse(
			raw
				.trim()
				.replace(/^```(?:json)?\s*/, "")
				.replace(/```$/, ""),
		);
		if (
			!Array.isArray(lines) ||
			!lines.length ||
			lines.length > 5 ||
			!lines.every(
				(v) =>
					Number.isInteger(v?.source) &&
					v.source > 0 &&
					v.source <= count &&
					typeof v.text === "string" &&
					v.text.trim() &&
					v.text.length <= 500,
			)
		)
			return;
		return lines.map(({ text, source }): { text: string; source: number } => ({ text, source }));
	} catch {
		return;
	}
}
