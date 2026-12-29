import { uuidv7 } from "@earendil-works/pi-roam/v1";
import { type ReactNode, useState } from "react";
import { Dispatch } from "./brief.tsx";
import type { BoardId, Command } from "./contract.ts";
import { assignedBrief, type Member, type Task } from "./model.ts";
import type { Change, Room } from "./work.tsx";

type FormProps = { change: Change; close: () => void } & (
	| { task: Task }
	| {
			task?: undefined;
			board: BoardId;
			rooms: Room[];
			moreSessions: ReactNode;
			people: Member[];
			revision: number;
			finish: (id: string, error?: string) => void;
	  }
);
export function TaskForm(props: FormProps) {
	const { task, change, close } = props;
	const [target, assign] = useState("");
	const [review, setReview] = useState<Extract<Command, { op: "add" }>>();
	const room = !props.task && props.rooms.find((r) => `agent:${r.id}` === target);
	const person = !props.task && props.people.find((p) => `person:${p.person}` === target);
	const unavailable = !!target && !room && !person;
	const agent = review?.assignment?.kind === "agent" ? review.assignment : undefined;
	return (
		<>
			<form
				hidden={!!review}
				data-ro-task-form=""
				onSubmit={async (e) => {
					e.preventDefault();
					if (unavailable || review) return;
					const data = new FormData(e.currentTarget);
					const fields = {
						title: String(data.get("title")).trim(),
						note: String(data.get("note")),
						due: String(data.get("due")),
					};
					if (task) {
						if (await change({ op: "edit", id: task.id, ...fields })) close();
						return;
					}
					const command: Extract<Command, { op: "add" }> = { op: "add", ...fields };
					if (room) {
						command.assignment = {
							kind: "agent",
							session: room.id,
							request: uuidv7(),
							text: String(data.get("instruction")),
						};
						const submitter = (e.nativeEvent as SubmitEvent).submitter;
						if (!submitter?.hasAttribute("data-ro-later")) {
							setReview(command);
							return;
						}
					} else if (person) command.assignment = { kind: "person", recipient: person.person };
					if (await change(command)) close();
				}}
			>
				<h3>{task ? "Edit task" : "New task"}</h3>
				<label>
					Title
					<input required pattern=".*\S.*" name="title" maxLength={160} defaultValue={task?.title} />
				</label>
				<div className={task ? undefined : "ro-assignment"}>
					{!props.task && (
						<label>
							Assign to
							<select name="assignee" value={target} onChange={(e) => assign(e.target.value)}>
								<option value="">Me</option>
								{unavailable && (
									<option value={target} disabled>
										Unavailable — choose again
									</option>
								)}
								{!!props.rooms.length && (
									<optgroup label="Project agents · sessions">
										{props.rooms.map((r) => (
											<option key={r.id} value={`agent:${r.id}`}>
												{r.name}
											</option>
										))}
									</optgroup>
								)}
								{!!props.people.length && (
									<optgroup label="People · available for handover">
										{props.people.map((p) => (
											<option key={p.person} value={`person:${p.person}`}>
												{p.name}
											</option>
										))}
									</optgroup>
								)}
							</select>
						</label>
					)}
					<label>
						Due date
						<input name="due" type="date" defaultValue={task?.due} />
					</label>
				</div>
				{!props.task && props.moreSessions}
				{unavailable ? (
					<p role="alert">This assignment is no longer available. Choose someone else.</p>
				) : room ? (
					<small>You’ll review the agent’s work and decide when the task is done.</small>
				) : person ? (
					<small>You stay responsible until {person.name} accepts the handover.</small>
				) : !props.task && !props.rooms.length && !props.people.length ? (
					<small>
						Only you are available. Start a project session or invite someone to join the handover list.
					</small>
				) : null}
				<label>
					Notes
					<textarea
						name="note"
						maxLength={2000}
						defaultValue={task?.note}
						placeholder={room ? "For the board only" : undefined}
					/>
				</label>
				{room && (
					<>
						<label>
							Instructions for the agent
							<textarea
								name="instruction"
								maxLength={2000}
								placeholder="What should the agent return? Include sources and limits."
							/>
						</label>
						<small>
							Only the title and instructions go to the session. Board readers can see the instructions and
							reply.
						</small>
					</>
				)}
				<div className="ro-row">
					<button type="submit" disabled={unavailable} className="ro-primary">
						{task ? "Save changes" : room ? "Review message" : person ? "Offer task" : "Add task"}
					</button>
					{room && (
						<button type="submit" data-ro-later="" className="ro-link">
							Save without sending
						</button>
					)}
				</div>
			</form>
			{review &&
				agent &&
				!props.task &&
				(room && room.id === agent.session ? (
					<Dispatch
						key={agent.request}
						room={room}
						board={props.board}
						task={assignedBrief(props.revision, review.title, agent)}
						change={change}
						creation={{ save: () => change(review), finish: props.finish, back: () => setReview(undefined) }}
					/>
				) : (
					<>
						<p role="alert">Session unavailable. Choose another assignment.</p>
						<button type="button" className="ro-link" onClick={() => setReview(undefined)}>
							Back to task
						</button>
					</>
				))}
		</>
	);
}
