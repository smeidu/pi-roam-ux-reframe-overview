import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as ctx, sessionOf, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	pluginFacet,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { Board, OverviewView } from "../contract.ts";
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
			as: owner,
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
		await page.open(`/w/${store.pi}/${project}?app=pi.coding.app`);
		const row = `[data-coding-row="${project}"]`;
		await b.settled(row);
		await b.evaluate(
			`document.querySelector('${row}').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:80,clientY:180,button:2}))`,
		);
		await b.wait(`Array.from(document.querySelectorAll('[role=menuitem]')).some(e=>e.innerText.trim()==='Overview')`);
		await b.evaluate(
			`Array.from(document.querySelectorAll('[role=menuitem]')).find(e=>e.innerText.trim()==='Overview').click()`,
		);
		await b.wait(`location.search.includes('${OverviewView}')`);
		await b.settled("[data-create-board]");
		assert.match(await b.text(".ro-sessions"), /Editing/);
		assert.doesNotMatch(await b.text(".ro-sessions"), /Outside/);
		await b.click("[data-create-board]");
		await b.settled("[data-new-task]");
		await b.click("[data-new-task]");
		await b.settled("input[name=title]");
		await b.type("input[name=title]", "Proofread the introduction");
		await b.click(".ro-detail button[type=submit]");
		await b.settled(".ro-task button");
		await b.reload();
		await b.settled(".ro-task button");
		assert.match(await b.text(".ro-task"), /Proofread/);
		await b.click(".ro-pin button");
		await b.settled("textarea[name=text]");
		await b.type("textarea[name=text]", "Hold publication until the trail is verified.");
		await b.click(".ro-detail button[type=submit]");
		await b.wait('document.querySelector(".ro-pin")?.innerText.includes("trail")');
		if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "desktop.png"));
		await b.size(PHONE);
		await b.settled(".ro-pin");
		assert(
			await b.evaluate(
				'document.querySelector(".ro-overview").scrollWidth <= document.querySelector(".ro-overview").clientWidth',
			),
		);
		if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "phone.png"));
		await b.click(".ro-split button.ro-primary");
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
			["Collect route notes", 3],
		] as const) {
			await b.click("[data-new-task]");
			await b.settled("input[name=title]");
			await b.type("input[name=title]", title);
			await b.click(".ro-detail button[type=submit]");
			await b.wait(`document.querySelector('.ro-task button')?.innerText.includes('${title}')`);
			await b.click(".ro-task button");
			const button = `.ro-detail fieldset > .ro-row button:nth-child(${stage})`;
			await b.settled(button);
			await b.click(button);
			await b.wait(`document.querySelector('${button}')?.getAttribute('aria-pressed')==='true'`);
			await b.click(".ro-detail > button");
			await b.settled("[data-new-task]");
		}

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
		await b.settled(".ro-log .ro-end");
		assert.match(await b.text(".ro-log"), /Since you left/);
		if (process.env.OVERVIEW_SHOTS) await b.screenshot(join(process.env.OVERVIEW_SHOTS, "review.png"));
		await b.click(".ro-log .ro-end");
		await b.wait('!document.querySelector(".ro-log .ro-end")');
		await b.click(".ro-brief .ro-primary");
		await b.settled(".ro-brief .ro-primary");
		await b.click(".ro-brief .ro-primary");
		await b.settled(".ro-saved");
		assert.match(await b.text(".ro-saved"), /two kilometres/);
		await b.click(".ro-detail > button");
		await b.wait(`document.querySelector('[data-stage="To do"] .ro-task')?.innerText.includes('Draft saved')`);
		assert.match(await b.text(".ro-pin"), /Hold publication/);
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(ctx);
	}
});
