import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as ctx, sessionOf, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	DESKTOP,
	ids,
	openPage,
	PHONE,
	person,
	pluginFacet,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { Board } from "../contract.ts";
import { fixture } from "./fixture.ts";

it("opens a real project in an isolated Pi, persists a board and offers only its own sessions", async (t) => {
	const { source, dir } = await fixture(t);
	await pluginFacet(source, "worker", ctx);
	const page = await openPage(
		{
			plugins: [
				source,
				TEST_MODEL_PROVIDER,
				...(process.env.REFRAME_COMPANION ? [process.env.REFRAME_COMPANION] : []),
			],
			viewport: DESKTOP,
			as: async (server, c) => person(server, { name: "Editor", in: [(await thingsStore(server.host, c)).pi] }, c),
			colorScheme: "light",
		},
		ctx,
	);
	const { browser: b, server } = page;
	try {
		const store = await thingsStore(server.host, ctx);
		const provider = await testModelProvider(
			server,
			{ workspace: store.pi, by: page.as, script: ["Draft received."] },
			ctx,
		);
		const by = { kind: "plugin" as const, plugin: ids.plugin("test.maker") };
		const project = await store.makeWorkspace(
			{ workspace: store.pi, kind: Project.name, name: "Field guide", input: { folder: dir }, by },
			ctx,
		);
		const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } };
		const room = await store.makeWorkspace(
			{ workspace: project, kind: SessionWorkspace.name, name: "Editing", input, by },
			ctx,
		);
		await store.makeWorkspace(
			{ workspace: store.pi, kind: SessionWorkspace.name, name: "Outside the project", input, by },
			ctx,
		);
		const empty = await store.makeWorkspace(
			{ workspace: store.pi, kind: Project.name, name: "Research", input: { folder: dir }, by },
			ctx,
		);
		await page.open(`/w/${store.pi}/${project}/${room}?app=pi.coding.app`);
		const row = `[data-coding-row="${project}"]`;
		const link = `[data-ro-project="${project}"]`;
		const session = `[data-coding-row="${room}"]`;
		const start = `[data-coding-start-composer="${project}"]`;
		const fold = `[data-coding-fold="${project}"]`;
		await b.settled(`[data-coding-session="${room}"]`);
		const band = "[data-title-row=up] [data-pane-tabs][data-top-band]";
		await b.settled(band);
		const chatBand = await b.box(band);
		const chatTab = await b.box(`${band} [data-pane-tab][data-active]`);
		await b.settled(`${band} [data-coding-add]`);
		const chatAdd = await b.box(`${band} [data-coding-add]`);
		const checkHeader = async () => {
			const tab = `${band} [data-pane-tab=overview][data-active]`;
			const add = `${band} [data-pane-group-end] [data-ro-add]`;
			await b.settled(tab);
			await b.settled(add);
			assert.equal(await b.text(tab), "Overview");
			assert.deepEqual(await b.box(band), chatBand);
			const plus = await b.box(add);
			assert.equal(plus.y, chatAdd.y);
			assert.equal(plus.height, chatAdd.height);
			const label = await b.box(tab);
			assert.equal(plus.x - label.x - label.width, chatAdd.x - chatTab.x - chatTab.width);
			assert.equal(await b.evaluate(`document.querySelectorAll('[data-pane-tabs]').length`), 1);
		};
		await b.settled(link);
		await b.click(fold);
		await b.wait(`!document.querySelector('${link}')`);
		await b.click(fold);
		await b.settled(link);
		await b.click(row);
		await b.settled("[data-coding-hosted-view] [data-pane-layout] [data-create-board]");
		await b.settled("[data-coding-sidebar]");
		await checkHeader();
		await b.click("[data-ro-new-session]");
		await b.settled(start);
		await b.click(link);
		await b.settled("[data-ro-add]");
		await b.click("[data-ro-add]");
		const make = `[data-things-add-thing="${project}"] [data-things-make="${SessionWorkspace.name}"]`;
		await b.settled(make);
		await b.click(make);
		await b.settled(start);
		await b.click(`[data-coding-row="${empty}"]`);
		await b.settled(`[data-ro-project="${empty}"]`);
		await b.wait(`document.querySelector('.ro-head h2')?.innerText==='Research'`);
		await b.settled("[data-create-board]");
		await b.click("[data-ro-add]");
		const doc = `[data-things-add-thing="${empty}"] [data-things-make="${DocumentKind.name}"]`;
		await b.settled(doc);
		await b.click(doc);
		await b.settled("[data-coding-hosted-view] [data-markdown-documents-view]");
		await b.settled(`[data-coding-level="${empty}"] [data-coding-thing]`);
		await b.click(session);
		await b.settled(`[data-coding-session="${room}"]`);
		await b.evaluate(
			`document.querySelector('${row}').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:80,clientY:180,button:2}))`,
		);
		await b.wait(`Array.from(document.querySelectorAll('[role=menuitem]')).some(e=>e.innerText.trim()==='Overview')`);
		await b.evaluate(
			`Array.from(document.querySelectorAll('[role=menuitem]')).find(e=>e.innerText.trim()==='Overview').click()`,
		);
		await b.settled("[data-coding-sidebar]");
		await b.settled("[data-create-board]");
		await checkHeader();
		assert.match(await b.text(".ro-sessions"), /Editing/);
		assert.doesNotMatch(await b.text(".ro-sessions"), /Outside/);
		await b.click("[data-create-board]");
		await b.settled("[data-new-task]");
		await b.settled(link);
		await b.wait(`document.querySelector('[data-coding-level="${project}"] [data-ro-board]')`);
		assert.equal(
			(await b.evaluate<string>(`document.querySelector('[data-coding-level="${project}"]').innerText`)).match(
				/Overview/g,
			)?.length,
			1,
		);
		await b.click("[data-new-task]");
		await b.settled("textarea[name=capture]");
		await b.type("textarea[name=capture]", "Proofread the introduction");
		await b.enter();
		await b.settled(".ro-task button");
		await b.reload();
		await b.settled(".ro-task button");
		assert.match(await b.text(".ro-task"), /Proofread/);
		const pin = ".ro-head [data-ro-pin]";
		const checkUnpinned = async () => {
			await b.settled(pin);
			assert.equal(await b.text(pin), "Pin decision");
			assert.equal(await b.evaluate(`!!document.querySelector('.ro-pin')`), false);
			const button = await b.box(pin);
			const sessionButton = await b.box("[data-ro-new-session]");
			assert(button.x + button.width <= sessionButton.x);
			assert(Math.abs(button.y + button.height / 2 - sessionButton.y - sessionButton.height / 2) < 1);
		};
		await checkUnpinned();
		if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "unpinned.png"));
		await b.size(PHONE);
		await b.settled("[data-pane-chip=overview]");
		await b.settled("[data-coding-rail-open]");
		await checkUnpinned();
		if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "unpinned-phone.png"));
		await b.size(DESKTOP);
		await b.settled(band);
		await b.settled(pin);
		await b.click(pin);
		await b.settled("textarea[name=text]");
		await b.type("textarea[name=text]", "Hold publication until the trail is verified.");
		await b.click(".ro-detail button[type=submit]");
		await b.wait('document.querySelector(".ro-pin")?.innerText.includes("trail")');
		assert.equal(await b.text(".ro-pin button"), "Edit");
		assert.equal(await b.evaluate(`!!document.querySelector('[data-ro-pin]')`), false);
		if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "desktop.png"));
		await b.size(PHONE);
		await b.settled(".ro-pin");
		await b.click("[data-coding-rail-open]");
		await b.settled(`[data-coding-drawer] ${link}`);
		await b.click(`[data-coding-drawer] ${session}`);
		await b.settled(`[data-coding-session="${room}"]`);
		await b.click("[data-coding-rail-open]");
		await b.settled(`[data-coding-drawer] ${link}`);
		await b.click(`[data-coding-drawer] ${link}`);
		await b.settled(".ro-pin");
		await b.wait(
			`!document.querySelector('[data-coding-drawer]') && !document.querySelector('[data-coding-drawer-kept]')?.getAnimations().length`,
		);
		assert(
			await b.evaluate(
				'document.querySelector(".ro-overview").scrollWidth <= document.querySelector(".ro-overview").clientWidth',
			),
		);
		await b.settled("[data-pane-chip=overview]");
		await b.settled("[data-pane-group-end] [data-ro-add]");
		if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "phone.png"));
		assert.equal(await b.evaluate(`!!document.querySelector('.ro-needs,.ro-fold[open]')`), false);
		await b.click('[data-column="Review"]');
		await b.wait(`!!document.querySelector('[data-stage="Review"][data-current]')`);
		await b.evaluate(
			`(()=>{const el=document.querySelector('.ro-board');for(const [type,clientX] of [['touchstart',70],['touchend',220]]){const touch=new Touch({identifier:1,target:el,clientX,clientY:120});el.dispatchEvent(new TouchEvent(type,{bubbles:true,touches:type==='touchstart'?[touch]:[],changedTouches:[touch]}))}})()`,
		);
		await b.wait(`!!document.querySelector('[data-column="In progress"][aria-pressed=true]')`);
		assert.equal(
			await b.evaluate(`Array.from(document.querySelectorAll('.ro-board section')).filter(e=>e.offsetWidth).length`),
			1,
		);
		await b.click('[data-column="To do"]');
		await b.click(".ro-tabs button:nth-child(2)");
		await b.settled(".ro-list input[type=checkbox]");
		await b.click(".ro-tabs button");
		await b.settled(".ro-board .ro-task button");
		await b.click(".ro-task button");
		await b.settled(".ro-brief textarea");
		await b.type(".ro-brief textarea", "Draft one sentence.");
		await b.click(".ro-brief button[type=submit]");
		await b.settled(".ro-dispatch .ro-primary");
		const message = await b.evaluate<string>('document.querySelector(".ro-dispatch .ro-text").textContent');
		const target = JSON.parse(message.slice(message.indexOf("{"), message.lastIndexOf("}") + 1));
		assert.equal(target.reply.kind, "draft");
		await b.click(".ro-dispatch .ro-primary");
		await b.wait('document.querySelector(".ro-dispatch output")');
		await b.wait('!document.querySelector(".ro-detail fieldset").disabled');
		await b.size({ ...DESKTOP, height: 1080 });
		await b.reload();
		await b.wait('document.querySelector(".ro-task")?.innerText.includes("Waiting for Pi")');
		for (const [title, stage] of [
			["Check trail distances", 2],
			["Collect route notes", 4],
		] as const) {
			await b.click("[data-new-task]");
			await b.settled("textarea[name=capture]");
			await b.type("textarea[name=capture]", title);
			await b.click("[data-ro-task-form] .ro-primary");
			await b.wait(`document.querySelector('.ro-task button')?.innerText.includes('${title}')`);
			await b.click(".ro-task button");
			const button = `.ro-detail fieldset > .ro-row button:nth-child(${stage})`;
			await b.settled(button);
			await b.click(button);
			await b.wait(`document.querySelector('${button}')?.getAttribute('aria-pressed')==='true'`);
			await b.click(".ro-detail > button");
			await b.settled("[data-new-task]");
		}

		await b.type("[data-new-task]", "Confirm the meeting point");
		await b.enter();
		await b.settled(".ro-start");
		// Exercise delivery to the real page; the separate harness test covers the tool call.
		await server.host.root(
			async (context) => {
				const ref = withTicks(
					await context.get(Board.contract, { workspace: room, thing: target.board }),
					"respond",
				);
				assert(ref);
				await ref.reply({ ...target.reply, text: "The trail follows the river for two kilometres." }, context);
			},
			ctx,
			{ principal: { kind: "worker", session: sessionOf(room) } },
		);
		await b.settled(".ro-log summary");
		await b.wait(`document.querySelector('.ro-needs')?.innerText.includes('Draft ready')`);
		assert.match(await b.text('[data-stage="Review"] .ro-task'), /Proofread/);
		assert.equal(await b.evaluate(`!!document.querySelector('.ro-fold[open]')`), false);
		await b.click(".ro-session-fold summary");
		await b.settled(".ro-session-fold a");
		await b.click(".ro-session-fold summary");
		if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "board.png"));
		if (process.env.REFRAME_COMPANION) {
			const path = `/w/${store.pi}/${project}?app=pi.coding.app`;
			await page.open(`${path}&modal=pi.chrome.me/preferences`);
			await b.settled("[data-reframe-switch]");
			await b.click("[data-reframe-switch]");
			await b.settled('[data-rf-option="smeidu"]');
			await b.click('[data-rf-option="smeidu"]');
			await b.wait('document.documentElement.dataset.rfTheme === "smeidu"');
			await page.open(path);
			await b.settled(".ro-board .ro-task button");
			const palette = await b.evaluate(`(() => {
				const bg = sel => getComputedStyle(document.querySelector(sel)).backgroundColor;
				return [bg("[data-coding-sidebar]"), bg(".ro-capture"), bg(".ro-capture textarea"), bg(".ro-board .ro-task button")];
			})()`);
			assert.deepEqual(palette, Array(4).fill("rgb(251, 243, 233)"));
			if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "board-ember.png"));
		}
		await b.click(".ro-start");
		await b.wait(
			`document.querySelector('[data-stage="In progress"]')?.innerText.includes('Confirm the meeting point')`,
		);
		assert.equal(await b.evaluate(`!!document.querySelector('[data-stage="In progress"] .ro-agent')`), false);
		await b.click(".ro-log summary");
		await b.settled(".ro-log .ro-end");
		assert.match(await b.text(".ro-log"), /Since you left/);
		// Even a second project without a board has its own link, alongside the project with a board.
		const foldEmpty = `[data-coding-fold="${empty}"]`;
		if (await b.evaluate(`document.querySelector('${foldEmpty}')?.getAttribute('aria-expanded')==='false'`))
			await b.evaluate(`document.querySelector('${foldEmpty}').click()`);
		await b.settled(`[data-ro-project="${empty}"]`);
		await b.settled(`${link}[aria-current=page]`);
		if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "review.png"));
		await b.click(".ro-log .ro-end");
		await b.wait('!document.querySelector(".ro-log .ro-end")');
		await b.click(".ro-log summary");
		await b.type("[data-new-task]", "Unfinished title");
		await b.click(".ro-needs summary");
		await b.settled(".ro-attention");
		await b.click(".ro-attention");
		await b.settled(".ro-brief .ro-primary");
		await b.click(".ro-brief .ro-primary");
		await b.settled(".ro-saved");
		assert.match(await b.text(".ro-saved"), /two kilometres/);
		await b.click(".ro-detail > button");
		await b.wait(
			`Array.from(document.querySelectorAll('[data-stage="Review"] .ro-task')).some(t=>t.innerText.includes('Draft saved'))`,
		);
		assert.equal(await b.evaluate(`document.querySelector('[data-new-task]').value`), "Unfinished title");
		assert.match(await b.text(".ro-pin"), /Hold publication/);
		await b.click(".ro-pin button");
		await b.settled("textarea[name=text]");
		await b.evaluate(`document.querySelector('textarea[name=text]').value=''`);
		await b.click(".ro-detail button[type=submit]");
		await checkUnpinned();
		const other = await store.make(
			{ workspace: project, kind: Board.name, name: "Research tasks", input: {}, by },
			ctx,
		);
		await b.settled(`[data-coding-thing="${other}"]`);
		await b.click(`[data-coding-thing="${other}"]`);
		await b.wait(`document.querySelector('.ro-head h2')?.innerText==='Overview board'`);
		await b.settled("[data-ro-settings]");
		await checkHeader();
		await checkUnpinned();
		if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "direct.png"));
		await b.click("[data-ro-add]");
		await b.settled(make);
		await b.escape();
		await b.wait(`!document.querySelector('[data-things-add-thing]')`);
		await b.click("[data-ro-settings]");
		await b.settled("[data-things-settings=thing]");
		// A board beside Chat must use its host tab instead of nesting a second layout.
		await page.open(`/w/${store.pi}/${project}/${room}/-/~thing/${other}?app=pi.coding.app`);
		await b.settled("[data-coding-session] [data-pane-body] [data-reframe-overview]");
		assert.equal(await b.evaluate(`document.querySelectorAll('[data-pane-layout]').length`), 1);
		assert.equal(await b.evaluate(`document.querySelectorAll('[data-ro-add]').length`), 0);
		await b.click(link);
		// The outgoing session board also has a New Session button. Wait for
		// the project pane, not a button that is about to be unmounted.
		await b.settled(`${band} [data-pane-tab=overview][data-active]`);
		await b.settled("[data-coding-hosted-view] [data-ro-new-session]");
		await b.click("[data-coding-hosted-view] [data-ro-new-session]");
		await b.settled(`${start} [contenteditable=true]`);
		await b.type(`${start} [contenteditable=true]`, "Check the field guide.");
		await b.enter();
		await b.wait(
			`document.querySelector('[data-coding-session]') && document.querySelector('[data-coding-session]').dataset.codingSession!=='${room}' && location.pathname.includes('${project}/')`,
		);
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(ctx);
	}
});

it("shows an empty project to a viewer without offering creation", async (t) => {
	const { source, dir } = await fixture(t);
	const page = await openPage(
		{
			plugins: [source, ...(process.env.REFRAME_COMPANION ? [process.env.REFRAME_COMPANION] : [])],
			viewport: DESKTOP,
			colorScheme: "dark",
			as: async (server, c) =>
				person(server, { name: "Reviewer", role: "viewer", in: [(await thingsStore(server.host, c)).pi] }, c),
		},
		ctx,
	);
	const { browser: b, server } = page;
	try {
		const store = await thingsStore(server.host, ctx);
		const by = { kind: "plugin" as const, plugin: ids.plugin("test.maker") };
		const project = await store.makeWorkspace(
			{ workspace: store.pi, kind: Project.name, name: "Archive research", input: { folder: dir }, by },
			ctx,
		);
		await page.open(`/w/${store.pi}/${project}?app=pi.coding.app`);
		await b.settled(`[data-ro-project="${project}"]`);
		await b.wait(`document.querySelector('.ro-empty')?.innerText.includes('No board available')`);
		assert.equal(
			await b.evaluate(`!!document.querySelector('[data-ro-new-session],[data-ro-add],[data-create-board]')`),
			false,
		);
		await store.make({ workspace: project, kind: Board.name, name: "Overview", input: {}, by }, ctx);
		await b.settled(".ro-work");
		assert.equal(await b.evaluate(`!!document.querySelector('.ro-pin,[data-ro-pin],[data-new-task]')`), false);
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(ctx);
	}
});

it("assigns during creation: review, save for later, send a project brief and offer a handover", async (t) => {
	const { source, dir } = await fixture(t);
	const page = await openPage(
		{
			plugins: [
				source,
				TEST_MODEL_PROVIDER,
				...(process.env.REFRAME_COMPANION ? [process.env.REFRAME_COMPANION] : []),
			],
			viewport: DESKTOP,
			colorScheme: "light",
			as: async (server, c) => person(server, { name: "Editor", in: [(await thingsStore(server.host, c)).pi] }, c),
		},
		ctx,
	);
	const { browser: b, server } = page;
	try {
		const store = await thingsStore(server.host, ctx);
		const provider = await testModelProvider(
			server,
			{ workspace: store.pi, by: page.as, script: ["Message received."] },
			ctx,
		);
		const by = { kind: "plugin" as const, plugin: ids.plugin("test.maker") };
		const project = await store.makeWorkspace(
			{ workspace: store.pi, kind: Project.name, name: "Field guide", input: { folder: dir }, by },
			ctx,
		);
		const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } };
		const room = await store.makeWorkspace(
			{ workspace: project, kind: SessionWorkspace.name, name: "Research", input, by },
			ctx,
		);
		await store.makeWorkspace(
			{ workspace: store.pi, kind: SessionWorkspace.name, name: "Outside the project", input, by },
			ctx,
		);
		const thing = await store.make({ workspace: project, kind: Board.name, name: "Overview", input: {}, by }, ctx);
		const other = await person(server, { name: "Reviewer", in: [store.pi] }, ctx);
		await server.host.root(
			async (c) => {
				const ref = withTicks(await c.get(Board.contract, { workspace: project, thing }), "write");
				assert(ref);
				await ref.change({ revision: 0, command: { op: "join" } }, c);
			},
			ctx,
			{ principal: other },
		);
		const count = async (n: number) =>
			server.host.root(
				async (c) => {
					const ref = withTicks(await c.get(Board.contract, { workspace: project, thing }), "read");
					assert(ref);
					assert.equal(JSON.parse(ref.snapshot.value).tasks.length, n);
				},
				ctx,
				{ principal: other },
			);
		await page.open(`/w/${store.pi}/${project}?app=pi.coding.app`);
		const choose = async (title: string, label: string) => {
			await b.settled("[data-new-task]");
			await b.click("[data-new-task]");
			await b.settled("select[name=assignee]");
			assert.deepEqual(
				await b.evaluate(`Array.from(document.querySelector('[name=assignee]').options,o=>o.textContent)`),
				["Me", "Research", "Reviewer"],
			);
			await b.type("textarea[name=capture]", title);
			await b.evaluate(
				`(()=>{const s=document.querySelector('[name=assignee]');s.value=Array.from(s.options).find(o=>o.textContent==='${label}').value;s.dispatchEvent(new Event('change',{bubbles:true}))})()`,
			);
		};
		const submit = "[data-ro-task-form] .ro-primary";
		await choose("Compare two routes", "Research");
		await b.settled("[data-ro-later]");
		await b.click(".ro-tools .ro-link");
		await b.type("[name=note]", "Discuss the options at our next review.");
		await b.type("[name=link]", "https://example.org/route");
		await b.evaluate(
			`(()=>{const e=document.querySelector('[data-new-task]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'Compare two routes\\nSummarize the trade-offs and flag missing information.');e.dispatchEvent(new Event('input',{bubbles:true}))})()`,
		);
		if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "assignment.png"));
		await b.click(submit);
		await b.settled("[data-ro-send]");
		await count(0);
		if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "assignment-review.png"));
		assert.match(await b.text("[data-ro-preview]"), /Compare two routes/);
		const message = await b.evaluate<string>(`document.querySelector('.ro-dispatch details .ro-text').textContent`);
		assert.match(message, /trade-offs/);
		assert.doesNotMatch(message, /Discuss the options|example\.org/);
		await b.click(".ro-dispatch .ro-link");
		await b.settled("[data-ro-later]");
		assert.equal(
			await b.evaluate(`document.querySelector('[name=note]').value`),
			"Discuss the options at our next review.",
		);
		await b.click("[data-ro-later]");
		await b.wait(`document.querySelector('.ro-task')?.innerText.includes('Not sent')`);
		await b.reload();
		await b.settled(".ro-agent");
		assert.match(await b.text(".ro-task"), /Not sent/);
		await count(1);
		await b.click(".ro-task button");
		await b.settled('.ro-detail a[href="https://example.org/route"]');
		await b.click(".ro-detail > button");
		await b.size(PHONE);
		await b.settled("[data-pane-chip=overview]");
		await choose("Check the trail length", "Research");
		await b.settled("[data-ro-later]");

		assert(
			await b.evaluate(
				`document.querySelector('.ro-overview').scrollWidth<=document.querySelector('.ro-overview').clientWidth`,
			),
		);
		if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "assignment-phone.png"));
		await b.click(submit);
		await b.settled("[data-ro-send]");
		await count(1);
		const exact = await b.evaluate<string>(`document.querySelector('.ro-dispatch details .ro-text').textContent`);
		const target = JSON.parse(exact.slice(exact.indexOf("{"), exact.lastIndexOf("}") + 1));
		await b.click("[data-ro-send]");
		const progress = '[data-stage="In progress"] .ro-task';
		await b.wait(`document.querySelector('${progress}')?.innerText.includes('Waiting for Pi')`);
		await count(2);
		assert.match(await b.text(progress), /Reviewer: Editor/);
		assert.match(await b.text(progress), /Research/);
		await server.host.root(
			async (c) => {
				const ref = withTicks(await c.get(Board.contract, { workspace: room, thing }), "respond");
				assert(ref);
				await ref.reply({ ...target.reply, kind: "question", text: "Include walking time?" }, c);
			},
			ctx,
			{ principal: { kind: "worker", session: sessionOf(room) } },
		);
		await b.wait(`document.querySelector('${progress}')?.innerText.includes('Needs input')`);
		await b.size(DESKTOP);
		await b.settled("[data-pane-tab=overview]");
		await choose("Review distances", "Reviewer");
		assert.equal(await b.text(submit), "Offer task");
		await b.click(submit);
		await b.wait(`document.querySelector('.ro-task')?.innerText.includes('Offered to Reviewer')`);
		await count(3);
		if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "assignment-board.png"));
		// A project with more than one selection page can reach older sessions
		// from the form without losing work or falling back to a different target.
		for (let i = 0; i < 51; i++)
			await store.makeWorkspace(
				{ workspace: project, kind: SessionWorkspace.name, name: `Session ${i}`, input, by },
				ctx,
			);
		await b.reload();
		await b.settled("form [data-ro-load-sessions]");
		await b.click("[data-new-task]");
		await b.settled("select[name=assignee]");
		await b.type("textarea[name=capture]", "Still editing");
		await b.settled("form [data-ro-load-sessions]");
		await b.click("form [data-ro-load-sessions]");
		await b.wait(`document.querySelectorAll('select[name=assignee] option').length===54`);
		assert.equal(await b.evaluate(`document.querySelector('[name=capture]').value`), "Still editing");
		assert.equal(await b.evaluate(`document.querySelector('[name=assignee]').value`), "");
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(ctx);
	}
});
