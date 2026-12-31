import type { Item } from "../schema";

// Only the published WeChat data uses references. Author data and saved games
// keep their original image strings. An ID is stable even if a chat is sorted.
const prefix = "avatar-ref:";

export function packChatAvatars(messages: Item[]) {
  const first = new Map<string, string>();
  for (const item of messages) {
    if (!item.avatar.startsWith("data:image/")) continue;
    const id = first.get(item.avatar);
    if (id === undefined) first.set(item.avatar, item.id);
    else item.avatar = prefix + id;
  }
}

export function restoreChatAvatars(messages: Item[]) {
  const images = new Map<string, string>();
  for (const { id, avatar } of messages) {
    if (avatar.startsWith("data:image/")) images.set(id, avatar);
  }
  for (const item of messages) {
    if (!item.avatar.startsWith(prefix)) continue;
    const src = images.get(item.avatar.slice(prefix.length));
    if (!src) throw new Error(`找不到消息 ${item.id} 引用的头像`);
    item.avatar = src;
  }
}
