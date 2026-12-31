import { withCancel } from "@earendil-works/pi-roam/v1";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { ConversationView } from "@earendil-works/pi-roam/v1/worker";
import { useEffect, useRef, useState } from "react";
import { type Period, parseSummary, updates } from "./briefing.ts";
import { Digest } from "./contract.ts";
import type { Snapshot } from "./model.ts";
import { time } from "./team.tsx";
import type { Change, Room } from "./work.tsx";

export function Update({
	needs,
	change,
	pending,
	moreSessions,
	board,
	seen,
	rooms,
	open,
}: {
	board: Snapshot;
	needs: { id: string; title: string; reason: string }[];
	change?: Change;
	pending: boolean;
	moreSessions: React.ReactNode;
	seen: number;
	rooms: Room[];
	open: (id: string) => void;
}) {
	const [period, setPeriod] = useState<Period>("seen");
	const [now] = useState(Date.now);
	const [draft, edit] = useState<{ revision: number; text: string }>();
	const [roomId, pick] = useState("");
	const { data, partial, from, rows } = updates(board, seen, period, now);
	const room = rooms.find((r) => r.id === roomId);
	return (
		<section className="ro-update">
			<div className="ro-row">
				<h2>Update me</h2>
				<select
					aria-label="Activity period"
					value={period}
					disabled={!!draft}
					onChange={(e) => setPeriod(e.target.value as Period)}
				>
					<option value="seen">{seen ? "Since marked seen" : "Last 24 hours · no marker"}</option>
					<option value="day">Last 24 hours</option>
					<option value="week">Last 7 days</option>
				</select>
			</div>
			<small>
				{from ? `From ${time(from)}` : `After revision ${seen}`} · through{" "}
				{time(Math.max(now, board.activity[0]?.at ?? 0))} · {rows.length} board change{rows.length === 1 ? "" : "s"}
			</small>
			{partial && <p>Earlier changes may be missing. Only the last 40 are kept.</p>}
			{needs.length > 0 && (
				<div className="ro-row ro-next">
					<strong>Up next · {needs.length} pending</strong>
					<button type="button" className="ro-link" onClick={() => open(needs[0]?.id ?? "")}>
						{needs[0]?.reason} · {needs[0]?.title} →
					</button>
				</div>
			)}
			<section className="ro-ai">
				<h3>Private briefing</h3>
				<p>
					Choose a session’s model. No chat message, tools or files. The provider receives the numbered sources
					below and may charge for use. Only you see the reply here; usage is recorded in the session.
				</p>
				<select aria-label="Use model from" value={roomId} onChange={(e) => pick(e.target.value)}>
					<option value="">No AI · read activity below</option>
					{rooms.map((r) => (
						<option key={r.id} value={r.id}>
							Use model from {r.name}
						</option>
					))}
				</select>
				{moreSessions}
				{room && <Generate key={`${room.id}-${period}-${seen}`} data={data} room={room} />}
			</section>
			<div className="ro-row">
				<h3>Board activity · No AI</h3>
				{change && (data.length > 0 || draft) && (
					<button
						type="button"
						className="ro-end ro-link"
						data-ro-draft=""
						onClick={() =>
							edit(
								draft
									? undefined
									: {
											revision: board.revision,
											text: data
												.slice(0, 3)
												.map((d) => `${d.by}: ${d.event}`)
												.join("\n"),
										},
							)
						}
					>
						{draft ? "Discard draft" : "Draft team check-in"}
					</button>
				)}
			</div>
			{draft && change && (
				<form
					onSubmit={async (e) => {
						e.preventDefault();
						if (draft.revision === board.revision && (await change({ op: "checkin", text: draft.text })))
							open("");
					}}
				>
					<label>
						Review before posting
						<textarea
							name="boardDigest"
							maxLength={2000}
							value={draft.text}
							onChange={(e) => edit({ ...draft, text: e.target.value })}
						/>
					</label>
					<small>
						Based on the latest board events in this period, not the AI reply or session preview. Everyone with
						board access can read your post.
					</small>
					{draft.revision !== board.revision && (
						<p role="alert">Board changed. Copy your edits and start a fresh draft.</p>
					)}
					<button
						className="ro-primary"
						type="submit"
						disabled={pending || !draft.text.trim() || draft.revision !== board.revision}
					>
						Post check-in
					</button>
				</form>
			)}
			{!data.length && <p>No changes in this period.</p>}
			{data.map((d, i) => {
				const ticket = board.tasks.find((t) => t.id === rows[i]?.task);
				return (
					<article tabIndex={-1} data-ro-source={d.source} key={d.source}>
						<strong>
							{d.source}. {d.event}
						</strong>{" "}
						{ticket && (
							<button className="ro-link" type="button" onClick={() => open(ticket.id)}>
								Open ticket →
							</button>
						)}
						<p>{d.excerpt}</p>
						<small>
							{d.by} · {time(Date.parse(d.at))}
						</small>
					</article>
				);
			})}
		</section>
	);
}
function Generate({ room, data }: { room: Room; data: ReturnType<typeof updates>["data"] }) {
	const feed = useHeld(Digest, { session: room.id }, ["choice"]);
	const models = useSessionModels(room.id, "own");
	const held = feed.kind === "ready" ? feed.held : undefined;
	const choice = held?.data.choice,
		send = held?.can.send;
	const provider = models.kind === "ready" ? models.rows.find((r) => r.provider === choice?.provider) : undefined;
	const action = useAction(held);
	const cancel = useRef<() => void>(undefined);
	useEffect(() => () => cancel.current?.(), []);
	const [result, set] = useState<{ key: string; lines: ReturnType<typeof parseSummary> }>();
	const [preview, show] = useState(false);
	const [included, include] = useState("");
	const main = useMainConversation(room.id);
	const conversation = useHeld(
		AgentConversation,
		preview && main.kind === "ready" ? { session: room.id, conversation: main.main } : undefined,
		["view"],
	);
	const view = conversation.kind === "ready" ? (conversation.held.data.view as ConversationView | null) : null;
	const message = view?.entries
		.flatMap((e) => e.model ?? [])
		.findLast((m) => m.role === "assistant" && m.stopReason === "stop");
	const excerpt =
		message?.role === "assistant"
			? message.content
					.flatMap((c) => (c.type === "text" ? [c.text] : []))
					.join(" ")
					.trim()
					.slice(0, 800)
			: "";
	const extra =
		preview && excerpt && included === excerpt
			? { source: data.length + 1, event: "Additional context · latest session reply", excerpt }
			: null;
	const sources = JSON.stringify(extra ? [...data, extra] : data);
	const key = JSON.stringify([choice, sources]);
	const offering = provider?.models.find((m) => m.model === choice?.model);
	if (!held || !send || !choice || !provider || !offering)
		return (
			<small>
				{feed.kind === "loading" || models.kind === "loading"
					? "Connecting…"
					: "Needs Send access and an available session model."}
			</small>
		);
	return (
		<>
			<strong>
				{provider.name} · {choice.model}
			</strong>
			{(offering.cost.input > 0 || offering.cost.output > 0) && (
				<small>
					Listed rates per million tokens: ${offering.cost.input} input · ${offering.cost.output} output. Actual
					charges may vary.
				</small>
			)}
			<small>
				Board activity below, including short excerpts. No additional session text unless you include it.
			</small>
			<button
				className="ro-link"
				type="button"
				onClick={() => {
					show(!preview);
					include("");
				}}
			>
				{preview ? "Remove preview" : `Preview latest reply from ${room.name}`}
			</button>
			{preview &&
				(excerpt ? (
					<div tabIndex={-1} data-ro-source={data.length + 1}>
						<p className="ro-text">{excerpt}</p>
						<label>
							<input
								type="checkbox"
								checked={!!extra}
								onChange={(e) => include(e.target.checked ? excerpt : "")}
							/>{" "}
							Include this excerpt as additional context (up to 800 characters, outside the period if older)
						</label>{" "}
						<a href={room.href}>Open session →</a>
					</div>
				) : (
					<small>No recent reply loaded.</small>
				))}
			{sources.length > 24000 && <small>Too much activity. Try a shorter period.</small>}
			<button
				data-ro-generate=""
				className="ro-primary"
				type="button"
				disabled={action.pending || sources.length > 24000 || (!data.length && !extra)}
				onClick={async () => {
					set(undefined);
					const response = await action.run(async (ctx) => {
						const scope = withCancel(ctx);
						cancel.current = () => scope.cancel();
						try {
							return await send.summarize({ choice, sources }, scope.context);
						} finally {
							cancel.current = undefined;
							scope.cancel();
						}
					});
					if (response.kind === "done")
						set({ key, lines: parseSummary(response.value, data.length + (extra ? 1 : 0)) });
				}}
			>
				{action.pending ? "Preparing…" : "Generate private briefing"}
			</button>
			{action.pending && (
				<button className="ro-link" type="button" onClick={() => cancel.current?.()}>
					Cancel
				</button>
			)}
			{action.error && <p role="alert">Briefing unavailable or cancelled. Your activity is still here.</p>}
			{result &&
				(result.key !== key ? (
					<p>Sources or model changed. Generate again to refresh.</p>
				) : !result.lines ? (
					<p role="alert">No usable citations returned. Check the activity below.</p>
				) : (
					<div data-ro-summary="">
						<small>AI summary · Check the sources</small>
						{result.lines.map(({ text, source }, i) => (
							<p key={`${i}-${text}`}>
								{text}{" "}
								<button
									type="button"
									className="ro-link"
									onClick={(e) =>
										e.currentTarget
											.closest(".ro-update")
											?.querySelector<HTMLElement>(`[data-ro-source="${source}"]`)
											?.focus()
									}
								>
									Source {source} ↗
								</button>
							</p>
						))}
					</div>
				))}
		</>
	);
}
