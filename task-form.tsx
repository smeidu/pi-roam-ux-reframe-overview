import { type ReactNode, useContext, useRef, useState } from "react";
import { Directory, Picker } from "./assignment.tsx";
import { Send } from "./brief.tsx";
import type { Assignment, BoardId, Command, Stage } from "./contract.ts";
import type { Task } from "./model.ts";
import type { Change } from "./work.tsx";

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
	const initial = useRef(task).current;
	const stale = (["title", "description", "note", "due", "link"] as const).some((k) => initial[k] !== task[k]);
	return (
		<form
			onSubmit={async (e) => {
				e.preventDefault();
				if (stale) return;
				const data = new FormData(e.currentTarget);
				if (
					await change({
						op: "edit",
						id: task.id,
						title: String(data.get("title")),
						description: String(data.get("description")),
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
				Description · shared when starting an agent
				<textarea name="description" defaultValue={task.description} maxLength={2000} />
			</label>
			<label>
				Board notes
				<textarea name="note" maxLength={2000} defaultValue={task.note} />
			</label>
			<Extras task={task} />
			<div className="ro-row">
				{stale && (
					<p role="alert">Someone changed these details. Copy your edits and reopen this ticket before saving.</p>
				)}
				<button type="submit" disabled={stale} className="ro-primary">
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
export function Composer({
	change,
	board,
	moreSessions,
	revision,
	finish,
	pending,
}: {
	change: Change;
	board: BoardId;
	moreSessions: ReactNode;
	revision: number;
	finish: (stage: Stage, id?: string, error?: string) => void;
	pending: boolean;
}) {
	const dir = useContext(Directory);
	const [target, assign] = useState<Assignment>({ kind: "me" });
	const [text, setText] = useState("");
	const [adding, onAdding] = useState(false);
	const [sending, onSending] = useState(false);
	const [expanded, expand] = useState(false);
	const form = useRef<HTMLFormElement>(null);
	const room = target.kind === "agent" ? dir?.rooms.find((r) => r.id === target.session) : undefined;
	const person = target.kind === "person" ? dir?.people.find((p) => p.person === target.recipient) : undefined;
	const unavailable = (target.kind === "agent" && !room) || (target.kind === "person" && !person);
	const [title = "", ...lines] = text.split("\n");
	const description = lines.join("\n").trim();
	const invalid =
		title.trim().length > 160
			? "Use up to 160 characters on the first line."
			: description.length > 2000
				? "Use up to 2,000 characters below the title."
				: "";
	function read(): Add | undefined {
		if (adding || sending || unavailable || invalid || !title.trim() || !form.current?.reportValidity()) return;
		const data = new FormData(form.current);
		return {
			op: "add",
			title: title.trim(),
			description,
			note: String(data.get("note")),
			due: String(data.get("due")),
			link: String(data.get("link")),
			assignment: target,
		};
	}
	return (
		<fieldset className="ro-capture" disabled={pending || sending}>
			<form
				ref={form}
				data-ro-task-form=""
				onSubmit={async (e) => {
					e.preventDefault();
					const command = read();
					if (command && (await change(command))) finish("To do");
				}}
			>
				<textarea
					name="capture"
					data-new-task=""
					rows={Math.min(7, Math.max(1, lines.length + 1))}
					aria-label="What should be done?"
					placeholder="What should be done?"
					value={text}
					onChange={(e) => setText(e.target.value)}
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
					<div className="ro-target ro-end">
						Assign to <Picker value={target} choose={assign} onAdding={onAdding} />
					</div>
					<button
						type="submit"
						className={room ? "" : "ro-primary"}
						disabled={adding || unavailable || !title.trim() || !!invalid}
					>
						{person ? "Offer task" : "Add"}
					</button>
					{room && !adding && (
						<Send
							key={room.id}
							board={board}
							room={room}
							change={change}
							add={{ read, revision }}
							label="Add & start"
							onSending={onSending}
							disabled={!title.trim() || !!invalid}
							finish={(id, error) => finish("In progress", id, error)}
						/>
					)}
				</div>
				{moreSessions}
				{adding ? null : unavailable ? (
					<p role="alert">Assignment unavailable. Choose again.</p>
				) : room ? (
					<small>
						Add saves only. Add &amp; start sends the text above to {room.name}. Session permissions and costs
						apply.
					</small>
				) : person ? (
					<small>You stay responsible until {person.name} accepts.</small>
				) : target.kind === "unassigned" ? (
					<small>Anyone who can write on this board can claim it.</small>
				) : null}
				{(invalid || (!title.trim() && text.trim())) && (
					<p role="alert">{invalid || "Put the title on the first line."}</p>
				)}
				<div hidden={!expanded} className="ro-options" onInvalid={() => expand(true)}>
					<Extras />
					<label>
						Board notes
						<textarea name="note" maxLength={2000} rows={2} placeholder="Not sent to the agent" />
					</label>
					<small>Shift + Enter adds a line. Due date, link and board notes stay on the board.</small>
				</div>
			</form>
		</fieldset>
	);
}
