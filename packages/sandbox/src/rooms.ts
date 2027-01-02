import { Room, type RoomLimits } from "./room.ts";

/** So long a room stays open when nothing happens in it. */
const IDLE = 2 * 60_000;

interface Place {
  room: Room;
  busy: number;
  closing?: NodeJS.Timeout;
}

/** The rooms that are open, one for each answer an agent is at work on. Each takes memory, so there are only so many. */
export class Rooms {
  readonly #open = new Map<string, Place>();
  readonly #waiting: (() => void)[] = [];
  readonly #most: number;
  readonly #limits: RoomLimits;

  constructor(most: number, limits: RoomLimits) {
    this.#most = most;
    this.#limits = limits;
  }

  async in<T>(whose: string, work: (room: Room, isNew: boolean) => Promise<T>): Promise<T> {
    const place = await this.#place(whose);
    clearTimeout(place.closing);
    place.busy++;
    try {
      return await work(place.room, !place.room.isOpen);
    } finally {
      place.busy--;
      place.closing = setTimeout(() => this.#close(whose), IDLE).unref();
      this.#waiting.shift()?.();
    }
  }

  async #place(whose: string): Promise<Place> {
    for (;;) {
      const there = this.#open.get(whose);
      if (there) return there;
      if (this.#open.size < this.#most) break;
      const [idle] = [...this.#open].find(([, { busy }]) => busy === 0) ?? [];
      if (idle) this.#close(idle);
      else await new Promise<void>((go) => this.#waiting.push(go));
    }
    const made: Place = { room: new Room(this.#limits), busy: 0 };
    this.#open.set(whose, made);
    return made;
  }

  #close(whose: string): void {
    const place = this.#open.get(whose);
    clearTimeout(place?.closing);
    place?.room.close();
    this.#open.delete(whose);
  }
}
