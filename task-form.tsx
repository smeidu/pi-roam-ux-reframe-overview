import { uuidv7 } from "@earendil-works/pi-roam/v1";
import { type ReactNode, useState } from "react";
import { Dispatch } from "./brief.tsx";
import type { BoardId, Command, Stage } from "./contract.ts";
import { assignedBrief, type Member, type Task } from "./model.ts";
import type { Change, Room } from "./work.tsx";

function Extras({ task }: { task?: Task }) {
	return (
		<div className="ro-extras">
			<label>
				Due date
				<input name="due" type="date" defaultValue={task?.due} />
			</label>
			<label>
				Attach link
				<input name="link" type="url" maxLength={2048} placeholder="https://…" defaultValue={task?.link} />
			</label>
		</div>
	);
}
export function TaskForm({ task, change, close }: { task: Task; change: Change; close: () => void }) {
	return (
		<form
			onSubmit={async (e) => {
				e.preventDefault();
				const data = new FormData(e.currentTarget);
				if (
					await change({
						op: "edit",
						id: task.id,
						title: String(data.get("title")),
						note: String(data.get("note")),
						due: String(data.get("due")),
						link: String(data.get("link")),
					})
				)
					close();
			}}
		>
			<h3>Edit task</h3>
			<label>
				Title
				<input required pattern=".*\S.*" name="title" maxLength={160} defaultValue={task.title} />
			</label>
			<label>
				Notes
				<textarea name="note" maxLength={2000} defaultValue={task.note} />
			</label>
			<Extras task={task} />
			<div className="ro-row">
				<button type="submit" className="ro-primary">
					Save changes
				</button>
				<button type="button" className="ro-link" onClick={close}>
					Cancel
				</button>
			</div>
		</form>
	);
}
type Add = Extract<Command, { op: "add" }>;
type Preview = Add & { assignment: Extract<Add["assignment"], { kind: "agent" }> };
export function Composer({
	change,
	board,
	rooms,
	people,
	moreSessions,
	revision,
	finish,
	pending,
}: {
	change: Change;
	board: BoardId;
	rooms: Room[];
	moreSessions: ReactNode;
	people: Member[];
	revision: number;
	finish: (stage: Stage, id?: string, error?: string) => void;
	pending: boolean;
}) {
	const [target, assign] = useState("");
	const [text, setText] = useState("");
	const [review, setReview] = useState<Preview>();
	const [expanded, expand] = useState(false);
	const [error, warn] = useState("");
	const room = rooms.find((r) => `agent:${r.id}` === target);
	const person = people.find((p) => `person:${p.person}` === target);
	const unavailable = !!target && !room && !person;
	const [title = "", ...lines] = text.split("\n");
	const description = lines.join("\n").trim();
	const invalid =
		title.trim().length > 160
			? "Use up to 160 characters on the first line."
			: description.length > 2000
				? "Use up to 2,000 characters below the title."
				: "";
	return (
		<fieldset className="ro-capture" disabled={pending}>
			<form
				hidden={!!review}
				data-ro-task-form=""
				onSubmit={async (e) => {
					e.preventDefault();
					if (review || unavailable || invalid || !title.trim()) return;
					const data = new FormData(e.currentTarget);
					const note = [room ? "" : description, String(data.get("note")).trim()].filter(Boolean).join("\n\n");
					if (note.length > 2000) {
						warn("Use up to 2,000 characters for the description and notes combined.");
						return;
					}
					const command: Add = {
						op: "add",
						title: title.trim(),
						note,
						due: String(data.get("due")),
						link: String(data.get("link")),
					};
					if (room) {
						const assignment = { kind: "agent" as const, session: room.id, request: uuidv7(), text: description };
						if (!(e.nativeEvent as SubmitEvent).submitter?.hasAttribute("data-ro-later")) {
							setReview({ ...command, assignment });
							return;
						}
						command.assignment = assignment;
					} else if (person) command.assignment = { kind: "person", recipient: person.person };
					if (await change(command)) finish("To do");
				}}
			>
				<textarea
					name="capture"
					data-new-task=""
					rows={Math.min(7, Math.max(1, lines.length + 1))}
					aria-label="What should be done?"
					placeholder="What should be done?"
					value={text}
					onChange={(e) => {
						setText(e.target.value);
						warn("");
					}}
					onKeyDown={(e) => {
						if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
							e.preventDefault();
							e.currentTarget.form?.requestSubmit();
						}
					}}
				/>
				<div className="ro-row ro-tools">
					<button type="button" className="ro-link" aria-expanded={expanded} onClick={() => expand(!expanded)}>
						{expanded ? "− Details" : "+ Details"}
					</button>
					<label className="ro-end">
						Assign to{" "}
						<select
							name="assignee"
							value={target}
							onChange={(e) => {
								assign(e.target.value);
								warn("");
							}}
						>
							<option value="">Me</option>
							{unavailable && (
								<option value={target} disabled>
									Unavailable
								</option>
							)}
							{!!rooms.length && (
								<optgroup label="Project agents · sessions">
									{rooms.map((r) => (
										<option key={r.id} value={`agent:${r.id}`}>
											{r.name}
										</option>
									))}
								</optgroup>
							)}
							{!!people.length && (
								<optgroup label="People · available for handover">
									{people.map((p) => (
										<option key={p.person} value={`person:${p.person}`}>
											{p.name}
										</option>
									))}
								</optgroup>
							)}
						</select>
					</label>
					<button type="submit" className="ro-primary" disabled={unavailable || !title.trim() || !!invalid}>
						{room ? "Review message" : person ? "Offer task" : "Add"}
					</button>
				</div>
				{moreSessions}
				{unavailable ? (
					<p role="alert">Assignment unavailable. Choose again.</p>
				) : room ? (
					<div className="ro-row ro-note">
						<small>
							Shift + Enter adds instructions. The title and instructions go to {room.name} after review.
						</small>
						<button type="submit" disabled={!title.trim() || !!invalid} data-ro-later="" className="ro-link">
							Save without sending
						</button>
					</div>
				) : person ? (
					<small>You stay responsible until {person.name} accepts.</small>
				) : null}
				{(invalid || error || (!title.trim() && text.trim())) && (
					<p role="alert">{invalid || error || "Put the title on the first line."}</p>
				)}
				<div hidden={!expanded} className="ro-options" onInvalid={() => expand(true)}>
					<Extras />
					<label>
						Board notes
						<textarea
							name="note"
							maxLength={2000}
							rows={2}
							placeholder="Not sent to the agent"
							onChange={() => warn("")}
						/>
					</label>
					<small>Shift + Enter adds a line. Due date, link and board notes stay on the board.</small>
				</div>
			</form>
			{review &&
				(room && room.id === review.assignment.session ? (
					<Dispatch
						key={review.assignment.request}
						room={room}
						board={board}
						task={assignedBrief(revision, review.title, review.assignment)}
						change={change}
						creation={{
							save: () => change(review),
							finish: (id, error) => finish("In progress", id, error),
							back: () => setReview(undefined),
						}}
					/>
				) : (
					<>
						<p role="alert">Session unavailable. Choose another assignment.</p>
						<button type="button" onClick={() => setReview(undefined)}>
							Back to task
						</button>
					</>
				))}
		</fieldset>
	);
}
