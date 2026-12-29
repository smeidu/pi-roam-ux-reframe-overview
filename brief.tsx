import { type SessionId, uuidv7 } from "@earendil-works/pi-roam/v1";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { ErrorLine, useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useState } from "react";
import { type BoardId, replyTool } from "./contract.ts";
import type { Task } from "./model.ts";
import type { Change, Room } from "./work.tsx";

// A board write reserves the turn first. Only the explicit second action submits
// the visible words under the current person's own Send permission.
export function BriefEditor({
	task,
	board,
	rooms,
	change,
	mine,
}: {
	task: Task;
	board: BoardId;
	rooms: Room[];
	change: Change;
	mine: boolean;
}) {
	const b = task.brief;
	const [chosen, setChosen] = useState<SessionId | undefined>(rooms[0]?.id);
	const [instruction, setInstruction] = useState("");
	const room = rooms.find((r) => r.id === (b?.session ?? chosen));
	if (!b && !mine) return null;
	const label = !b
		? "Ask Pi"
		: b.answer?.kind === "draft"
			? "Review draft"
			: b.answer
				? "Pi needs an answer"
				: "Open brief";
	return (
		<section className="ro-brief" data-state={b?.answer?.kind}>
			<h3>{label}</h3>
			{b && (
				<>
					<p className="ro-text">{b.instruction}</p>
					{room ? <a href={room.href}>Open {room.name} →</a> : <p>Session not loaded or unavailable.</p>}
					{b.answer && <blockquote className="ro-text">{b.answer.text}</blockquote>}
					{mine && (
						<div className="ro-row">
							{b.answer?.kind === "draft" && (
								<button
									type="button"
									className="ro-primary"
									onClick={() => change({ op: "save", id: task.id })}
								>
									{task.saved ? "Replace saved draft" : "Save draft to task"}
								</button>
							)}
							<button type="button" onClick={() => change({ op: "cancel", id: task.id })}>
								{b.answer ? "Discard response" : "Close brief"}
							</button>
						</div>
					)}
				</>
			)}
			{mine && b && !b.answer && room && (
				<Dispatch key={b.request} task={task} board={board} room={room} change={change} />
			)}
			{mine && (!b || b.answer) && (
				<form
					onSubmit={async (e) => {
						e.preventDefault();
						if (!room) return;
						if (await change({ op: "ask", id: task.id, session: room.id, request: uuidv7(), text: instruction }))
							setInstruction("");
					}}
				>
					{!b && (
						<label>
							Session
							<select
								value={room?.id ?? ""}
								onChange={(e) => setChosen(rooms.find((r) => r.id === e.target.value)?.id)}
							>
								<option value="" disabled>
									Choose a session
								</option>
								{rooms.map((r) => (
									<option key={r.id} value={r.id}>
										{r.name}
									</option>
								))}
							</select>
						</label>
					)}
					<label>
						{!b
							? "Brief, allowed sources and limits"
							: b.answer?.kind === "draft"
								? "Revision request"
								: "Your answer"}
						<textarea
							required
							maxLength={2000}
							value={instruction}
							onChange={(e) => setInstruction(e.target.value)}
							placeholder="Describe the work and what Pi must not do."
						/>
					</label>
					<p>
						Shared with board readers. {b ? "Replaces the current response. " : ""}You’ll review the message
						before sending it to the session.
					</p>
					<button type="submit" disabled={!room || !instruction.trim()}>
						Prepare message
					</button>
				</form>
			)}
		</section>
	);
}
// A new task is previewed before it exists. Persist it first; if delivery
// fails, keep that one task open for retry, never create a second copy.
type Creation = {
	save: () => Promise<boolean>;
	finish: (id: string, error?: string) => void;
	back: () => void;
};
export function Dispatch({
	room,
	task,
	board,
	change,
	creation,
}: {
	room: Room;
	task: Pick<Task, "id" | "brief">;
	board: BoardId;
	change: Change;
	creation?: Creation;
}) {
	const main = useMainConversation(room.id);
	const feed = useHeld(
		AgentConversation,
		main.kind === "ready" ? { session: room.id, conversation: main.main } : undefined,
		[],
	);
	const held = feed.kind === "ready" ? feed.held : undefined;
	const sender = held?.can.send;
	const action = useAction(held);
	const [sent, setSent] = useState(false);
	const b = task.brief;
	if (!b) return null;
	const message = `${b.instruction}\n\nUX-reframe · Overview: reply once to this explicit brief using ${replyTool} (or its code-mode equivalent). Arguments: ${JSON.stringify({ board, reply: { id: task.id, request: b.request, kind: "draft", text: "Your draft here" } })}. Use kind "question" for clarification instead. The reply is shared with board readers: keep it under 6000 characters and exclude secrets and private session content. Do not publish, make external changes or mark work done. If the tool is unavailable, tell me in this session.`;
	return (
		<div className="ro-dispatch">
			{creation && (
				<>
					<h3>Review message to {room.name}</h3>
					<div className="ro-brief">
						<p className="ro-text" data-ro-preview="">
							{b.instruction}
						</p>
					</div>
					<small>
						People in this session can see the message. The board keeps the instructions and reply. Board notes,
						links and due dates are not sent.
					</small>
				</>
			)}
			<details>
				<summary>Exact message to {room.name}</summary>
				<p className="ro-text">{message}</p>
			</details>
			<p>
				Pi uses the session’s existing permissions and may incur costs. Closing a brief rejects later replies; it
				does not stop a run. Use the session to stop Pi.
			</p>
			<div className="ro-row">
				{sent || b.sent ? (
					<output>Message sent. Waiting for Pi’s reply.</output>
				) : sender ? (
					<button
						type="button"
						className="ro-primary"
						data-ro-send=""
						disabled={action.pending}
						onClick={async () => {
							let created = false;
							const result = await action.run(async (ctx) => {
								if (creation) {
									if (!(await creation.save())) return false;
									created = true;
								}
								await sender.submit({ parts: [message], whenBusy: "followUp", requestId: b.request }, ctx);
								return true;
							});
							if (result.kind === "done" && result.value) {
								setSent(true);
								const recorded = await change({ op: "sent", id: task.id, request: b.request });
								creation?.finish(
									task.id,
									recorded
										? undefined
										: "Message sent, but the board could not confirm it. Check the session before retrying.",
								);
							} else if (created) {
								creation?.finish(
									task.id,
									`Task saved. Delivery not confirmed. Check the session before retrying. ${result.kind === "failed" ? result.error : ""}`,
								);
							}
						}}
					>
						{creation ? "Create task & send" : `Send to ${room.name}`}
					</button>
				) : (
					<p>
						{main.kind === "loading" || (main.kind === "ready" && feed.kind === "loading")
							? "Connecting…"
							: "Sending is unavailable in this session."}
					</p>
				)}
				{creation && (
					<button type="button" className="ro-link" disabled={action.pending || sent} onClick={creation.back}>
						Back to task
					</button>
				)}
			</div>
			<ErrorLine text={action.error} />
		</div>
	);
}
