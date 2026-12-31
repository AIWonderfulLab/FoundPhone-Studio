import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createServer } from "vite";
const [
  mode = "validate",
  file = process.env.STORY_FILE || "stories/template/story.json",
] = process.argv.slice(2);
const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, entries: [] },
  server: { middlewareMode: true },
  appType: "custom",
});
let source = "",
  json = "",
  lineOffset = 0;
// Map JSON paths to source positions without executing any author code.
function positions(text) {
  let i = 0;
  const out = new Map();
  const ws = () => {
    while (/\s/.test(text[i] || "") && i < text.length) i++;
  };
  const str = () => {
    const a = i++;
    while (i < text.length) {
      if (text[i++] === '"') break;
      if (text[i - 1] === "\\") i++;
    }
    return JSON.parse(text.slice(a, i));
  };
  function value(p) {
    ws();
    out.set(p, i);
    if (text[i] === "{") {
      i++;
      ws();
      while (text[i] !== "}") {
        const key = str();
        ws();
        i++;
        value(p ? p + "." + key : key);
        ws();
        if (text[i] !== ",") break;
        i++;
        ws();
      }
      i++;
    } else if (text[i] === "[") {
      i++;
      ws();
      let n = 0;
      while (text[i] !== "]") {
        value(p + "." + n++);
        ws();
        if (text[i] !== ",") break;
        i++;
        ws();
      }
      i++;
    } else if (text[i] === '"') str();
    else {
      while (i < text.length && !/[\s,}\]]/.test(text[i])) i++;
    }
  }
  value("");
  return out;
}
try {
  source = await readFile(file, "utf8");
  if (Buffer.byteLength(source) > 100 * 1024 * 1024)
    throw Error("脚本不能超过100MB");
  json = source;
  if (/\.md$/i.test(file)) {
    const match = /```json\s*\n([\s\S]*?)```/.exec(source);
    if (!match)
      throw Error(
        "Markdown 需要一个 ```json 剧情数据块；自然语言由创作 AI 转换，不在运行时调用 AI",
      );
    json = match[1];
    lineOffset =
      source.slice(0, match.index + match[0].indexOf(match[1])).split("\n")
        .length - 1;
  }
  const raw = JSON.parse(json);
  if (file === "stories/template/story.json") {
    try {
      const overrides = JSON.parse(
        await readFile("stories/template/chat-overrides.json", "utf8"),
      );
      raw.revision = overrides.revision ?? raw.revision;
      raw.contacts.push(...(overrides.contacts || []));
      raw.chats.push(...(overrides.newChats || []));
      const mediaById = new Map(
        raw.chats.flatMap((chat) => chat.messages.map(({ id, media }) => [id, media])),
      );
      for (const { mediaFrom, ...post } of overrides.moments || []) {
        if (mediaFrom) {
          post.media = mediaById.get(mediaFrom);
          if (!post.media) throw Error(`找不到朋友圈图片 ${mediaFrom}`);
        }
        (raw.content.wechat ??= []).push(post);
      }
      for (const override of overrides.chats || []) {
        const chat = raw.chats?.find((item) => item.id === override.chatId);
        if (!chat) throw Error(`找不到覆盖目标聊天 ${override.chatId}`);
        const ids = new Set(chat.messages.map((message) => message.id));
        chat.messages.push(
          ...(override.messages || []).filter((message) => !ids.has(message.id)),
        );
        if (override.removeMessageIds?.length) {
          const removed = new Set(override.removeMessageIds);
          chat.messages = chat.messages.filter((message) => !removed.has(message.id));
        }
        chat.messages.sort((a, b) => a.time.localeCompare(b.time));
        for (const [firstId, secondId] of override.swapMessagePairs || []) {
          const first = chat.messages.findIndex((message) => message.id === firstId);
          const second = chat.messages.findIndex((message) => message.id === secondId);
          if (first < 0 || second < 0 || chat.messages[first].time !== chat.messages[second].time) {
            throw Error(`无法交换聊天消息顺序 ${firstId} / ${secondId}`);
          }
          [chat.messages[first], chat.messages[second]] = [chat.messages[second], chat.messages[first]];
        }
      }
      for (const [app, ids] of Object.entries(
        overrides.removeContentIds || {},
      )) {
        const removed = new Set(ids);
        raw.content[app] = (raw.content[app] || []).filter(
          (item) => !removed.has(item.id),
        );
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  const { compileStory, storySchema } = await server.ssrLoadModule(
    "/src/story-engine/compiler.ts",
  );
  const { story, work } = compileStory(raw);
  if (mode === "test" || mode === "build") {
    const { testStory } = await server.ssrLoadModule(
      "/src/story-engine/testStory.ts",
    );
    const errors = testStory(story, work);
    if (errors.length) throw Error(errors.join("\n"));
  }
  if (mode === "schema") {
    const { z } = await import("zod");
    await mkdir("schemas", { recursive: true });
    await writeFile(
      "schemas/story.schema.json",
      JSON.stringify(z.toJSONSchema(storySchema), null, 2) + "\n",
    );
  } else if (mode === "build") {
    await mkdir("public", { recursive: true });
    const { packChatAvatars } = await server.ssrLoadModule(
      "/src/runtime/chatAvatars.ts",
    );
    packChatAvatars(work.data.wechat ?? []);
    await writeFile("public/work.json", JSON.stringify(work) + "\n");
    const blank = compileStory(
      JSON.parse(await readFile("stories/blank/story.json", "utf8")),
    ).work;
    await writeFile(
      "public/blank-work.json",
      JSON.stringify(blank, null, 2) + "\n",
    );
    {
      const preview = compileStory(
        JSON.parse(await readFile("stories/test-preview/story.json", "utf8")),
      ).work;
      await writeFile(
        "public/test-work.json",
        JSON.stringify(preview, null, 2) + "\n",
      );
    }
  } else if (!["validate", "test"].includes(mode))
    throw Error("未知命令 " + mode);
  console.log(
    `${file}: ${mode} 通过 (${work.apps.filter((a) => a.installed).length} Apps, ${Object.values(work.data).flat().length} records, ${work.nodes.length} events, ${story.tests.length} paths)`,
  );
} catch (e) {
  let map = new Map();
  try {
    map = positions(json);
  } catch {}
  const issues = e.issues?.map((i) => ({
    field: i.path.join("."),
    message: i.message,
  })) || [{ field: e.field || "", message: e.message }];
  for (const issue of issues) {
    let field = issue.field;
    while (!map.has(field) && field.includes("."))
      field = field.slice(0, field.lastIndexOf("."));
    const syntaxPosition = /position (\d+)/.exec(issue.message);
    const pos = syntaxPosition
      ? Number(syntaxPosition[1])
      : map.get(field) || 0;
    const line = json.slice(0, pos).split("\n").length + lineOffset;
    console.error(`${file}:${line} [${issue.field || "$"}] ${issue.message}`);
  }
  process.exitCode = 1;
} finally {
  await server.close();
}
