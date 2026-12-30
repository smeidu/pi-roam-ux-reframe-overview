import { forbidden, invalid, type PersonId, type SessionId, type ShareRow, uuidv7 } from "@earendil-works/pi-roam/v1";
import type { Assignment, Command, Decision, Reply, Stage } from "./contract.ts";

export type Member = { person: PersonId; name: string };
export type Entry =
	| {
			at?: number;
			text: string;
			by: Member;
			kind: "comment" | "instruction";
			session?: SessionId;
			request?: string;
			sent?: boolean;
	  }
	| { at?: number; text: string; kind: "draft" | "question" | "saved"; session: SessionId };
export type Brief = {
	manualStage?: boolean;
	session: SessionId;
	request: string;
	instruction: string;
	sent?: boolean;
	answer?: { kind: Reply["kind"]; text: string };
};
export type Task = {
	id: string;
	title: string;
	note: string;
	description?: string;
	unassigned?: boolean;
	agent?: SessionId;
	thread?: Entry[];
	reviewed?: boolean;
	link?: string;
	due: string;
	stage: Stage;
	owner: Member;
	offer?: Member;
	brief?: Brief;
	saved?: { text: string; session: SessionId; by: Member; at: number };
};
export type Snapshot = {
	revision: number;
	decision?: Decision & { by: Member; at: number };
	members: Member[];
	tasks: Task[];
	activity: { at: number; by: string; what: string; person?: PersonId }[];
};
export const empty = (): Snapshot => ({ revision: 0, members: [], tasks: [], activity: [] });
export type Mutation =
	| {
			actor: Member;
			recipient?: Member;
			revision: number;
			manage: boolean;
			command: Command | { op: "pin"; decision: Decision };
	  }
	| { session: SessionId; reply: Reply };
function reject(message: string): never {
	throw invalid("args", `Overview: ${message}`);
}
function deny(): never {
	throw forbidden("Overview: not permitted for this task.");
}
function nonempty(text: string) {
	return text.trim() || reject("Enter some text.");
}
function details(input: Pick<Task, "due" | "title" | "note" | "link" | "description">) {
	const due = input.due;
	if (
		due &&
		(!/^\d{4}-\d{2}-\d{2}$/.test(due) ||
			!Number.isFinite(Date.parse(due)) ||
			new Date(due).toISOString().slice(0, 10) !== due)
	)
		reject("Invalid due date.");
	const link = input.link?.trim() || undefined;
	if (link) {
		let url: URL;
		try {
			url = new URL(link);
		} catch {
			return reject("Enter a full web link.");
		}
		if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
			reject("Use an HTTP or HTTPS link without credentials.");
	}
	return { due, link, description: input.description?.trim(), title: nonempty(input.title), note: input.note.trim() };
}
// Board role and name come from the caller's Pi share list, not form data.
export function participants(rows: readonly ShareRow[]): Member[] {
	return rows.flatMap((r) =>
		r.party.kind === "person" && r.role !== "viewer" ? [{ person: r.party.person, name: r.name }] : [],
	);
}
export function ticketText(t: Pick<Task, "title" | "description">) {
	return [t.title.trim(), t.description?.trim()].filter(Boolean).join("\n\n");
}
export function newTaskId(revision: number, request: string) {
	return `task-${revision}-${request}`;
}
export function stageOf(task: Task): Stage {
	return task.stage === "Review" ? "In progress" : task.stage;
}
export function stageLabel(stage: Stage) {
	return stage === "In progress" ? "Doing" : stage;
}
// Adapt old snapshots on read. Never promote old board notes to agent-visible text.
// A legacy open turn keeps its original reply address and any already saved draft.
export function upgrade(t: Task) {
	if (t.thread) return;
	const b = t.brief;
	t.thread = [];
	if (t.saved) t.thread.push({ kind: "saved", session: t.saved.session, text: t.saved.text, at: t.saved.at });
	if (b) {
		t.agent = b.session;
		if (b.instruction.startsWith(`${t.title}\n\n`) && b.instruction.length <= t.title.length + 2002)
			t.description = b.instruction.slice(t.title.length + 2);
		else if (!b.sent && !b.answer && b.instruction !== t.title) t.description = b.instruction;
		t.thread.push({
			by: t.owner,
			kind: "instruction",
			session: b.session,
			text: b.instruction,
			request: b.request,
			sent: !!(b.sent || b.answer),
		});
		if (b.answer) t.thread.push({ ...b.answer, session: b.session });
	}
	if (t.stage === "Review" && !b) t.reviewed = false;
	t.stage = stageOf(t);
}
export function readBoard(data: string): Snapshot {
	const board: Snapshot = JSON.parse(data);
	for (const t of board.tasks) upgrade(t);
	return board;
}
function start(t: Task, actor: Member, session: SessionId, request: string, instruction: string, at: number) {
	if ((t.thread?.length ?? 0) > 198) reject("This conversation is full. Start a new ticket.");
	if (t.thread?.some((e) => e.kind === "instruction" && e.request === request)) deny();
	t.agent = session;
	t.brief = { session, request, instruction };
	t.thread?.push({ kind: "instruction", by: actor, session, request, text: instruction, at });
	delete t.reviewed;
}
function detach(t: Task) {
	delete t.brief;
	delete t.reviewed;
}
// Runs inside a single database transaction on a private copy. Human writes use
// optimistic concurrency; agent replies match a specific pending turn instead.
export function apply(board: Snapshot, m: Mutation, now: number) {
	function log(by: string, what: string) {
		board.revision++;
		board.activity.unshift({ by, what, at: now, person: "actor" in m ? m.actor.person : undefined });
		board.activity.length = Math.min(40, board.activity.length);
	}
	if ("reply" in m) {
		const r = m.reply;
		const t = board.tasks.find((t) => t.id === r.id);
		if (
			!t?.brief ||
			t.stage === "Done" ||
			t.brief.session !== m.session ||
			t.brief.request !== r.request ||
			t.brief.answer
		)
			deny();
		upgrade(t);
		t.brief.answer = { kind: r.kind, text: nonempty(r.text) };
		const entry = t.thread?.find((e) => e.kind === "instruction" && e.request === r.request);
		if (entry?.kind === "instruction") entry.sent = true;
		t.thread?.push({ ...t.brief.answer, at: now, session: m.session });
		// A response cannot undo a person's move or complete a task.
		if (!t.brief.sent && !t.brief.manualStage && t.stage === "To do") t.stage = "In progress";
		t.brief.sent = true;
		return log("Pi", `${r.kind === "draft" ? "Returned draft" : "Asked a question"} · ${t.title}`);
	}
	if (m.command.op !== "sent" && m.revision !== board.revision)
		reject("The board changed. Check the latest version and try again.");
	const { actor, command: c, recipient: eligible } = m;
	const me = actor.person;
	const record = (what: string) => log(actor.name, what);
	const member = (id: PersonId) => board.members.find((p) => p.person === id);
	function assign(t: Task, a: Assignment) {
		const recipient =
			a.kind === "person"
				? a.recipient === me
					? deny()
					: eligible?.person === a.recipient
						? eligible
						: reject("Recipient not available.")
				: undefined;
		detach(t);
		delete t.agent;
		delete t.offer;
		delete t.unassigned;
		if (recipient) t.offer = recipient;
		if (a.kind === "agent") t.agent = a.session;
		if (a.kind === "unassigned") t.unassigned = true;
	}
	switch (c.op) {
		case "pin": {
			if (!m.manage) deny();
			const text = c.decision.text.trim();
			if (text) board.decision = { ...c.decision, text, by: actor, at: now };
			else delete board.decision;
			return record(text ? "Pinned a decision" : "Removed the decision");
		}
		case "join":
			if (member(me)) reject("Already listed.");
			if (board.members.length >= 100) reject("The handover list is full.");
			board.members.push(actor);
			return record("Available for handovers");
		case "leave":
			board.members = board.members.filter((p) => p.person !== me);
			for (const t of board.tasks) if (t.offer?.person === me) delete t.offer;
			return record("Left the handover list");
		case "add": {
			if (board.tasks.length >= 100) reject("Remove finished tasks first (100 tasks per board).");
			const a = c.assignment;
			const fields = details(c);
			const request = a?.kind === "agent" ? a.request : undefined;
			const task: Task = {
				...fields,
				id: request ? newTaskId(board.revision, request) : uuidv7(),
				stage: "To do",
				owner: actor,
				thread: [],
			};
			if (a) assign(task, a);
			if (a?.kind === "agent") {
				task.description ??= a.text?.trim();
				if (request) start(task, actor, a.session, request, ticketText(task), now);
			}
			board.tasks.unshift(task);
			return record(
				`${task.offer ? `Offered to ${task.offer.name}` : task.agent ? "Assigned to agent" : "Added"} · ${task.title}`,
			);
		}
	}
	const t = board.tasks.find((t) => t.id === c.id) ?? reject("This task no longer exists.");
	upgrade(t);
	const note = (verb: string) => record(`${verb} · ${t.title}`);
	const mine = t.owner.person === me;
	if (c.op === "comment") {
		// Keep space for an outstanding reply. Never truncate existing work.
		if ((t.thread?.length ?? 0) >= (t.brief && !t.brief.answer ? 199 : 200))
			reject("This conversation is full. Start a new ticket.");
		t.thread?.push({ at: now, by: actor, text: nonempty(c.text), kind: "comment" });
		return note("Commented");
	}
	if (c.op === "reclaim") {
		if (!m.manage || mine) deny();
		assign(t, { kind: "me" });
		t.owner = actor;
		return note("Took ownership");
	}
	if (c.op === "accept" || c.op === "decline") {
		const recipient = t.offer?.person === me;
		if (!t.offer || (!recipient && !(mine && c.op === "decline"))) deny();
		if (c.op === "accept") t.owner = actor;
		delete t.offer;
		return note(c.op === "accept" ? "Accepted handover" : mine ? "Withdrew offer" : "Declined handover");
	}
	if (t.unassigned && c.op === "assign" && c.assignment.kind === "me") {
		assign(t, c.assignment);
		t.owner = actor;
		return note("Claimed");
	}
	if (!mine) deny();
	if (c.op === "assign" || c.op === "offer") {
		const a = c.op === "offer" ? { kind: "person" as const, recipient: c.recipient } : c.assignment;
		assign(t, a);
		return note(
			t.offer
				? `Offered to ${t.offer.name}`
				: t.unassigned
					? "Unassigned"
					: t.agent
						? "Assigned to agent"
						: "Assigned to self",
		);
	}
	if (c.op === "sent") {
		if (t.brief?.request !== c.request) deny();
		if (!t.brief.sent) {
			const entry = t.thread?.find((e) => e.kind === "instruction" && e.request === c.request);
			if (entry?.kind === "instruction") entry.sent = true;
			t.brief.sent = true;
			if (!t.brief.manualStage && t.stage === "To do") t.stage = "In progress";
			return note("Sent to agent");
		}
		return;
	}
	if (c.op === "reviewed") {
		if (!t.brief?.answer && t.reviewed !== false) deny();
		t.reviewed = true;
		return note("Reviewed");
	}
	if (c.op === "ask") {
		if (t.stage === "Done" || t.offer || t.unassigned || (t.agent && t.agent !== c.session)) deny();
		start(t, actor, c.session, c.request, nonempty(c.text), now);
		return note("Requested agent work");
	}
	// Older clients may still send save/cancel. Neither discards conversation history.
	if (c.op === "save" || c.op === "cancel") {
		const b = t.brief;
		if (!b) deny();
		if (c.op === "save") {
			if (b.answer?.kind !== "draft") deny();
			t.saved = { text: b.answer.text, session: b.session, by: actor, at: now };
		}
		detach(t);
		return note(c.op === "save" ? "Saved draft" : "Closed request");
	}
	switch (c.op) {
		case "move": {
			t.stage = c.stage === "Review" ? "In progress" : c.stage;
			if (t.brief) t.brief.manualStage = true;
			if (c.stage === "Done") {
				detach(t);
				delete t.offer;
			} else if (c.stage === "Review") t.reviewed = false;
			return note(stageLabel(t.stage));
		}
		case "edit":
			Object.assign(t, details(c));
			return note("Edited");
		case "remove":
			if (t.stage !== "Done") deny();
			board.tasks = board.tasks.filter((task) => task.id !== t.id);
			return note("Removed");
	}
}
