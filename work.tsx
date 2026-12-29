import { MyMarks, type PersonId, type SessionId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	createPortal,
	ErrorLine,
	type Held,
	useAction,
	useHeld,
	useLinks,
	useSelection,
} from "@earendil-works/pi-roam/v1/web";
import type { SessionStatus } from "@earendil-works/pi-roam/v1/web/sessions";
import { createContext, type ReactNode, useContext, useRef, useState } from "react";
import { BriefEditor } from "./brief.tsx";
import { type Board, type BoardId, BoardRows, type Command, Seen, type Stage } from "./contract.ts";
import { type Member, type Snapshot, stageLabel, stageOf, type Task } from "./model.ts";
import { Composer, TaskForm } from "./task-form.tsx";

// Keep the pin action tied to the selected board’s permissions and revision,
// even when it appears beside New Session in the project header.
export const PinTarget = createContext<HTMLSpanElement | null>(null);
export type Room = { id: SessionId; name: string; status: SessionStatus; reason: string | undefined; href: string };
export type Change = (command: Command) => Promise<boolean>;
const stages: Stage[] = ["To do", "In progress", "Review", "Done"];
const time = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
function session(t: Task, rooms: Room[]) {
	return rooms.find((r) => r.id === t.brief?.session);
}
function state(t: Task, rooms: Room[]) {
	if (t.offer) return `Offered to ${t.offer.name}`;
	if (!t.brief) return t.saved && t.stage !== "Done" ? "Draft saved" : "";
	if (t.brief.answer) return t.brief.answer.kind === "question" ? "Needs input" : "Draft ready";
	if (!t.brief.sent) return "Not sent";
	const status = session(t, rooms)?.status;
	return status === "working"
		? "Session running"
		: status === "failed"
			? "Session failed"
			: !status
				? "Session unavailable"
				: "Waiting for Pi";
}
function attention(t: Task, me: PersonId, rooms: Room[], today: string) {
	if (t.stage === "Done") return;
	if (t.offer) return t.offer.person === me ? "Handover" : undefined;
	if (t.owner.person !== me) return;
	if (t.brief) {
		if (t.brief.answer || !t.brief.sent || session(t, rooms)?.status === "failed") return state(t, rooms);
	} else if (t.stage === "Review") return "Review";
	if (t.due && t.due <= today) return t.due === today ? "Due today" : "Overdue";
}
export function Work({
	workspace,
	id,
	me,
	held,
	rooms,
	sessions,
	moreSessions,
}: {
	workspace: WorkspaceId;
	id: BoardId;
	me: PersonId;
	held: Held<typeof Board.contract, readonly ["snapshot"]>;
	rooms: Room[];
	sessions: ReactNode;
	moreSessions: ReactNode;
}) {
	const pinTarget = useContext(PinTarget);
	const action = useAction(held);
	const links = useLinks();
	const { write, manage } = held.can;
	const board: Snapshot = JSON.parse(held.data.snapshot);
	const { tasks, revision, decision, members } = board;
	const [selected, select] = useState("");
	const [deliveryError, report] = useState<string>();
	const [pinAt, startPin] = useState(0);
	const [mine, filter] = useState(false);
	const [list, layout] = useState(false);
	const [drag, dragging] = useState("");
	const active = tasks.find((t) => t.id === selected);
	const source = rooms.find((r) => r.id === decision?.source);
	const mineOnly = (t: Task) => t.owner.person === me || t.offer?.person === me;
	const visible = mine ? tasks.filter(mineOnly) : tasks;
	const [column, showColumn] = useState<Stage>("To do");
	const [composer, reset] = useState(0);
	const touch = useRef<{ x: number; y: number } | null>(null);
	const now = new Date();
	const today = new Date(now.valueOf() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
	// Don't turn every ordinary task into a notification. Put questions and
	// reviews before reminders, without changing the order of the board.
	const needs = write
		? tasks
				.flatMap((task) => {
					const reason = attention(task, me, rooms, today);
					return reason ? [{ task, reason }] : [];
				})
				.sort((a, b) => Number(!!b.task.brief?.answer) - Number(!!a.task.brief?.answer))
		: [];
	const required = new Set(needs.map(({ task }) => task.id));
	const unread = rooms.filter((r) => r.status === "unread").length;
	const columns = stages.map((stage) => ({ stage, group: visible.filter((t) => stageOf(t) === stage) }));
	const joined = members.some((m) => m.person === me);
	const change: Change = async (command) => {
		if (!write) return false;
		const result = await action.run((ctx) => write.change({ revision, command }, ctx));
		return result.kind === "done";
	};
	function open(task: string) {
		if (!task && active) showColumn(stageOf(active));
		report(undefined);
		select(task);
	}
	const detail =
		(selected === "pin" && manage) || active ? (
			<div key={selected} className="ro-detail">
				<button type="button" className="ro-link" onClick={() => open("")}>
					← Overview
				</button>
				<ErrorLine text={deliveryError} />
				<fieldset disabled={action.pending}>
					{selected === "pin" && manage ? (
						<form
							onSubmit={async (e) => {
								e.preventDefault();
								const f = new FormData(e.currentTarget);
								const source = rooms.find((r) => r.id === f.get("source"))?.id;
								const result = await action.run((ctx) =>
									manage.pin({ revision: pinAt, decision: { text: String(f.get("text")), source } }, ctx),
								);
								if (result.kind === "done") open("");
							}}
						>
							<h3>Pinned decision</h3>
							<label>
								Decision and reason
								<textarea maxLength={2000} name="text" defaultValue={decision?.text} />
							</label>
							<label>
								Source session (optional)
								<select name="source" defaultValue={source?.id ?? ""}>
									<option value="">No link</option>
									{rooms.map((r) => (
										<option key={r.id} value={r.id}>
											{r.name}
										</option>
									))}
								</select>
							</label>
							<p>
								Shared with board readers. A link does not grant session access. Leave the text empty to unpin.
							</p>
							{revision !== pinAt && (
								<p role="alert">
									The board changed. Return to Overview and check the latest decision before editing.
								</p>
							)}
							<button className="ro-primary" type="submit" disabled={revision !== pinAt}>
								Save decision
							</button>
						</form>
					) : (
						active && (
							<TaskDetail
								task={active}
								board={id}
								members={members}
								change={change}
								rooms={rooms}
								edit={!!write}
								me={me}
								manage={!!manage}
								close={() => open("")}
							/>
						)
					)}
				</fieldset>
				<ErrorLine text={action.error} />
			</div>
		) : null;
	const editDecision = () => {
		startPin(revision);
		open("pin");
	};
	return (
		<>
			{detail}
			{/* Keep the inline draft mounted when a card or decision is opened. */}
			<div hidden={!!detail}>
				{decision ? (
					<section className="ro-pin">
						<div className="ro-row">
							<strong>Pinned decision</strong>
							{manage && (
								<button type="button" className="ro-link ro-end" onClick={editDecision}>
									Edit
								</button>
							)}
						</div>
						<p className="ro-text">{decision.text}</p>
						<small>
							{decision.by.name} · {time(decision.at)}{" "}
							{source ? (
								<a href={source.href}>View source →</a>
							) : decision.source ? (
								" · Source unavailable or not loaded"
							) : null}
						</small>
					</section>
				) : !detail && manage && pinTarget ? (
					createPortal(
						<button type="button" className="ro-link" data-ro-pin="" onClick={editDecision}>
							Pin decision
						</button>,
						pinTarget,
					)
				) : null}
				{write && (
					<Composer
						key={composer}
						board={id}
						change={change}
						rooms={rooms}
						moreSessions={moreSessions}
						revision={revision}
						people={members.filter((p) => p.person !== me)}
						pending={action.pending}
						finish={(stage, task, error) => {
							reset((n) => n + 1);
							showColumn(stage);
							if (task && error) {
								open(task);
								report(error);
							}
						}}
					/>
				)}
				{needs.length > 0 && (
					<details className="ro-needs">
						<summary>
							Needs you · {needs.length}{" "}
							<small>
								{needs[0]?.reason} · {needs[0]?.task.title}
							</small>
						</summary>
						{needs.map(({ task, reason }) => (
							<button type="button" className="ro-attention" key={task.id} onClick={() => open(task.id)}>
								<span>{reason}</span>
								<strong>{task.title}</strong>
								<small>
									{task.brief?.answer?.text.slice(0, 100) ??
										(task.offer ? `From ${task.owner.name}` : (session(task, rooms)?.name ?? task.due))}
								</small>
								<span>→</span>
							</button>
						))}
					</details>
				)}
				<section className="ro-work" aria-label="Project work">
					<div className="ro-row">
						<div className="ro-tabs">
							<button type="button" aria-pressed={!list} onClick={() => layout(false)}>
								Board
							</button>
							<button type="button" aria-pressed={list} onClick={() => layout(true)}>
								List
							</button>
						</div>
						<button className="ro-end" type="button" aria-pressed={mine} onClick={() => filter(!mine)}>
							Mine only
						</button>
						{!write && <small>Read only</small>}
					</div>
					<ErrorLine text={action.error} />
					{!list && (
						<fieldset className="ro-columns" aria-label="Board column">
							{columns.map(({ stage, group }) => (
								<button
									key={stage}
									type="button"
									data-column={stage}
									data-notice={group.some((t) => required.has(t.id)) ? "" : undefined}
									aria-pressed={column === stage}
									onClick={() => showColumn(stage)}
								>
									{stageLabel(stage)} <small>{group.length}</small>
								</button>
							))}
						</fieldset>
					)}
					<div
						className={list ? "ro-list" : "ro-board"}
						onTouchStart={(e) => {
							const point = e.touches[0];
							touch.current = e.touches.length === 1 && point ? { x: point.clientX, y: point.clientY } : null;
						}}
						onTouchEnd={(e) => {
							const start = touch.current,
								end = e.changedTouches[0];
							touch.current = null;
							if (list || !start || !end || e.touches.length) return;
							const dx = end.clientX - start.x,
								dy = end.clientY - start.y;
							if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
								const next = stages[stages.indexOf(column) + (dx < 0 ? 1 : -1)];
								if (next) showColumn(next);
							}
						}}
					>
						{columns.map(({ stage, group }) => {
							return (
								// biome-ignore lint/a11y/noStaticElementInteractions: optional drag shortcut; task buttons expose every move by keyboard.
								<section
									key={stage}
									data-stage={stage}
									data-current={column === stage ? "" : undefined}
									onDragOver={(e) => {
										if (drag) e.preventDefault();
									}}
									onDrop={(e) => {
										if (!drag) return;
										e.preventDefault();
										void change({ op: "move", stage, id: drag });
										dragging("");
									}}
								>
									<h4>
										{stageLabel(stage)} <small>{group.length}</small>
									</h4>
									{group.map((t) => {
										const can = !!write && me === t.owner.person && !t.offer && !t.brief;
										const status = state(t, rooms);
										return (
											<div className="ro-task" key={t.id} data-needs={required.has(t.id) ? "" : undefined}>
												{list && (
													<input
														type="checkbox"
														aria-label={`Complete ${t.title}`}
														disabled={!can || action.pending}
														checked={t.stage === "Done"}
														onChange={() =>
															change({
																op: "move",
																id: t.id,
																stage: t.stage === "Done" ? "To do" : "Done",
															})
														}
													/>
												)}
												<button
													type="button"
													draggable={!list && can}
													onDragStart={(e) => {
														e.dataTransfer.setData("text/plain", t.id);
														dragging(t.id);
													}}
													onDragEnd={() => dragging("")}
													onClick={() => {
														showColumn(stage);
														open(t.id);
													}}
												>
													<strong>{t.title}</strong>
													{t.note && !t.brief && !list && (
														<small className="ro-description">{t.note}</small>
													)}
													{t.brief && (
														<span className="ro-agent">
															Agent: {session(t, rooms)?.name ?? "Unavailable"}
														</span>
													)}
													{status && <span data-state={t.brief?.answer?.kind}>{status}</span>}
													<small>
														{t.brief && "Reviewer: "}
														{t.owner.name}
														{me === t.owner.person ? " (you)" : ""}
														{t.due && ` · ${t.due}`}
													</small>
												</button>
												{!list && can && stage === "To do" && (
													<button
														className="ro-start ro-link"
														type="button"
														disabled={action.pending}
														aria-label={`Start ${t.title}`}
														onClick={async () => {
															if (await change({ op: "move", stage: "In progress", id: t.id }))
																showColumn("In progress");
														}}
													>
														Start →
													</button>
												)}
											</div>
										);
									})}
									{!group.length && <small className="ro-none">No tasks</small>}
								</section>
							);
						})}
					</div>
				</section>
				<details className="ro-fold ro-session-fold">
					<summary>
						Sessions{" "}
						<small>
							{rooms.length}
							{unread ? ` · ${unread} unread` : ""}
						</small>
					</summary>
					{sessions}
				</details>
				<Catchup board={board} id={id} me={me} workspace={workspace} />
				<div className="ro-row ro-footer">
					{write && (
						<button
							type="button"
							className="ro-link"
							disabled={action.pending}
							onClick={() => change({ op: joined ? "leave" : "join" })}
						>
							{joined ? "Leave handover list" : "Make me available for handovers"}
						</button>
					)}
					<a
						className="ro-end"
						data-ro-settings=""
						href={links.href({ kind: "thing", workspace, thing: id }, { kind: "settings" })}
					>
						Board settings
					</a>
				</div>
			</div>
		</>
	);
}
function TaskDetail({
	task: t,
	board,
	members,
	change,
	rooms,
	edit,
	me,
	manage,
	close,
}: {
	task: Task;
	board: BoardId;
	members: Member[];
	change: Change;
	rooms: Room[];
	edit: boolean;
	me: PersonId;
	manage: boolean;
	close: () => void;
}) {
	const [editing, set] = useState(false);
	const mine = edit && t.owner.person === me;
	const free = mine && !t.offer && !t.brief;
	if (editing && free) return <TaskForm task={t} change={change} close={() => set(false)} />;
	const id = t.id;
	return (
		<>
			<h2>{t.title}</h2>
			<small>
				{t.brief && "Reviewer: "}
				{t.owner.name} · {stageLabel(stageOf(t))} {t.due && `· ${t.due}`}
			</small>
			{t.note && <p className="ro-text">{t.note}</p>}
			{t.link && (
				<a href={t.link} rel="noreferrer" target="_blank">
					{t.link} ↗
				</a>
			)}
			{free && (
				<div className="ro-row">
					{stages.map((stage) => (
						<button
							type="button"
							aria-pressed={stage === t.stage}
							key={stage}
							disabled={stage === t.stage}
							onClick={() => change({ op: "move", id, stage })}
						>
							{stageLabel(stage)}
						</button>
					))}
					<button type="button" className="ro-link" onClick={() => set(true)}>
						Edit
					</button>
				</div>
			)}
			{t.saved && (
				<section className="ro-saved">
					<strong>
						Draft saved by {t.saved.by.name} · {time(t.saved.at)}
					</strong>
					<p className="ro-text">{t.saved.text}</p>
					<small>Not published. Task status is separate.</small>
				</section>
			)}
			{t.offer ? (
				<div className="ro-row">
					<p>Offered to {t.offer.name}</p>
					{edit && t.offer.person === me && (
						<button type="button" className="ro-primary" onClick={() => change({ op: "accept", id })}>
							Accept handover
						</button>
					)}
					{(mine || (edit && t.offer.person === me)) && (
						<button type="button" onClick={() => change({ op: "decline", id })}>
							{mine ? "Withdraw" : "Decline"}
						</button>
					)}
				</div>
			) : (
				t.stage !== "Done" && <BriefEditor task={t} board={board} rooms={rooms} change={change} mine={mine} />
			)}
			{free && t.stage !== "Done" && (
				<details>
					<summary>Hand over</summary>
					<p>
						Only people who joined this board’s handover list appear here. You stay responsible until accepted.
					</p>
					{members
						.filter((p) => p.person !== me)
						.map((p) => (
							<button
								type="button"
								key={p.person}
								onClick={() => change({ op: "offer", id, recipient: p.person })}
							>
								Offer to {p.name}
							</button>
						))}
				</details>
			)}
			{free && t.stage === "Done" && (
				<details>
					<summary>Remove completed task</summary>
					<button
						type="button"
						onClick={async () => {
							if (await change({ op: "remove", id })) close();
						}}
					>
						Delete task and saved draft
					</button>
				</details>
			)}
			{!mine && manage && (
				<details>
					<summary>Recover task as editor</summary>
					<p>
						Take ownership if the owner is unavailable. This closes outstanding offers and briefs, not active
						runs.
					</p>
					<button type="button" onClick={() => change({ op: "reclaim", id })}>
						Take ownership
					</button>
				</details>
			)}
		</>
	);
}

function Catchup({ board, id, me, workspace }: { board: Snapshot; id: BoardId; me: PersonId; workspace: WorkspaceId }) {
	const selection = useSelection(BoardRows, { workspace });
	const hold = useHeld(MyMarks, {}, []);
	const marks = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(marks);
	const row = selection.kind === "ready" ? selection.rows.find((r) => r.row === id) : undefined;
	const value = row?.marks[Seen.name];
	const seen = typeof value === "number" ? value : 0;
	const unread = board.activity.filter((a, i) => a.person !== me && board.revision - i > seen);

	if (!board.activity.length) return null;
	return (
		<details className="ro-log ro-fold">
			<summary>
				Project activity <small>{row && unread.length ? `${unread.length} new` : board.activity.length}</small>
			</summary>
			<div className="ro-row">
				{row && unread.length > 0 && <strong>Since you left · {unread.length}</strong>}
				{marks && row && unread.length > 0 && (
					<button
						type="button"
						disabled={action.pending}
						className="ro-link ro-end"
						onClick={() =>
							action.run((ctx) =>
								marks.plain.set({ workspace, row: id, mark: Seen.name, value: board.revision }, ctx),
							)
						}
					>
						Mark all seen
					</button>
				)}
			</div>
			<ErrorLine text={action.error} />
			{board.activity.map((a, i) => (
				<div className="ro-entry" key={`${a.at}-${i}`}>
					<span>{a.what}</span>
					<small>
						{a.by} · {time(a.at)}
					</small>
				</div>
			))}
		</details>
	);
}
