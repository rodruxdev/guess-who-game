import { type Room, ROOM_FORMAT, type RoomStore } from "../rooms";
import type { Client, Log } from "./connection";
import { createSaved } from "./saved";

const peopleOf = ({ people }: Room) => Object.values(people).flatMap((person) => (person ? [person.personId] : []));

export function createRoomStore(redis: Client, listening: Client, log: Log): RoomStore {
  const { create, save, handOver, moveWorkOf, remove, ...others } = createSaved<Room, "room">({
    redis,
    listening,
    log,
    type: "room",
    format: ROOM_FORMAT,
  });
  return {
    ...others,
    create: (room, personId, previous, plan) => create(room.code, room, personId, previous, plan),
    save: (room, plan, entering) => save(room.code, room, peopleOf(room), plan, entering),
    handOver: (room, plan, change) => handOver(room.code, room, peopleOf(room), plan, change),
    lookLater: (room, due) => moveWorkOf(room.code, room, "room", due),
    remove: (room) => remove(room.code, room, peopleOf(room), ["room"]),
  };
}
