import { open } from "node:fs/promises";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { layers, namedFlavor } from "@protomaps/basemaps";
import { PMTiles, type Source } from "pmtiles";

const packed = promisify(gzip);
const WHOSE =
  '<a href="https://protomaps.com">Protomaps</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

/** A file on this server, read piece by piece: it may hold the whole earth. */
function onDisk(path: string): Source {
  const file = open(path);
  file.catch(() => {}); // told to whoever asks for the first piece
  return {
    getKey: () => path,
    async getBytes(offset, length) {
      const data = new Uint8Array(length);
      await (await file).read(data, 0, length, offset);
      return { data: data.buffer };
    },
  };
}

/** A map from a file of one's own: how it looks, and its pieces. */
export function ownMap(file: string) {
  const isFar = /^https?:/.test(file);
  const map = new PMTiles(isFar ? file : onDisk(file));
  const style = async (isDark: boolean, language: string) => {
    const { minZoom, maxZoom, minLon, minLat, maxLon, maxLat } = await map.getHeader();
    return {
      version: 8,
      sources: {
        map: {
          type: "vector",
          tiles: ["/api/maps/tiles/{z}/{x}/{y}"],
          minzoom: minZoom,
          maxzoom: maxZoom,
          bounds: [minLon, minLat, maxLon, maxLat],
          attribution: WHOSE,
        },
      },
      layers: layers("map", namedFlavor(isDark ? "dark" : "light"), { lang: language }),
    };
  };
  const tile = async ([z = NaN, x = NaN, y = NaN]: readonly number[]): Promise<Response> => {
    const size = 2 ** z;
    const isGood = [z, x, y].every((one) => Number.isInteger(one) && one >= 0);
    const found = isGood && z <= 26 && x < size && y < size && (await map.getZxy(z, x, y));
    // Empty is an answer too: there is nothing but sea.
    if (!found) return new Response(null, { status: 204 });
    return new Response(await packed(found.data), {
      headers: {
        "content-type": "application/vnd.mapbox-vector-tile",
        "content-encoding": "gzip",
        "cache-control": "public, max-age=86400",
      },
    });
  };
  /** Said at the start, not when the first person looks. A place far away may be back in a minute. */
  const isThere = async (): Promise<void> => {
    try {
      await map.getHeader();
    } catch (error) {
      const why = `The map ${file} can't be opened: ${(error as Error).message}`;
      if (!isFar) throw new Error(why, { cause: error });
      console.warn(why);
    }
  };
  return { style, tile, isThere };
}
