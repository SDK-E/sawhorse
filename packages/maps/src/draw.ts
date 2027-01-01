import {
  GeolocateControl,
  LngLat,
  LngLatBounds,
  Map as Ground,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type GeoJSONSource,
  type StyleSpecification,
} from "maplibre-gl";
import type { FeatureCollection, Point } from "geojson";
import { distance, type Around, type Position } from "./distance.ts";

/** One place on the map. */
export interface Place {
  at: Position;
  /** What people call it. */
  title: string;
  /** A second line, when somebody presses on it. */
  text?: string | undefined;
  /** The page about it. */
  href?: string | undefined;
}
export interface Drawing {
  style: StyleSpecification | string;
  /** Where the worker and the looks of the library are. */
  parts: string;
  say: (text: string) => string;
  places: readonly Place[];
  /** What is shown first. Left out: all places. */
  view?: Around | undefined;
  /** What is shown when there are no places either. */
  start?: Around | undefined;
  onMove?: ((view: Around) => void) | undefined;
  /** Somebody pressed on the map, or moved the one pin. */
  onPick?: ((at: Position) => void) | undefined;
}
const pointOf = ({ latitude, longitude }: Position): [number, number] => [longitude, latitude];
const placeOf = ({ lat, lng }: { lat: number; lng: number }): Position => ({
  latitude: Number(lat.toFixed(6)),
  // Around the earth once more is the same place.
  longitude: Number((((((lng + 180) % 360) + 360) % 360) - 180).toFixed(6)),
});

const WORDS = {
  "Map.Title": "Map",
  "NavigationControl.ZoomIn": "Zoom in",
  "NavigationControl.ZoomOut": "Zoom out",
  "GeolocateControl.FindMyLocation": "Where I am",
  "GeolocateControl.LocationNotAvailable": "Your device doesn't say where you are",
  "AttributionControl.ToggleAttribution": "Who made this map",
  "Popup.Close": "Close",
  "CooperativeGesturesHandler.WindowsHelpText": "Use Ctrl + scroll to zoom the map",
  "CooperativeGesturesHandler.MacHelpText": "Use ⌘ + scroll to zoom the map",
  "CooperativeGesturesHandler.MobileHelpText": "Use two fingers to move the map",
};

/** All of them in sight, or the one with the streets around it. */
function boundsOf({ places, view, start }: Drawing): LngLatBounds {
  const first = view ?? (places.length === 0 ? start : undefined);
  if (first)
    return LngLatBounds.fromLngLat(new LngLat(...pointOf(first.near)), first.within * 1000);
  const all = new LngLatBounds();
  for (const { at } of places) all.extend(pointOf(at));
  return all.isEmpty() ? new LngLatBounds([-170, -58, 170, 75]) : all;
}

const button = (look: string, text: string, label: string): HTMLButtonElement => {
  const made = document.createElement("button");
  Object.assign(made, { type: "button", className: look, textContent: text });
  made.setAttribute("aria-label", label);
  return made;
};

/** What stands in the box above a pin. As text, whoever wrote it. */
function about({ title, text, href }: Place): HTMLElement {
  const box = document.createElement("div");
  const name = document.createElement(href ? "a" : "strong");
  name.textContent = title;
  if (href) name.setAttribute("href", href);
  box.append(name);
  if (text) box.append(Object.assign(document.createElement("div"), { textContent: text }));
  return box;
}

const SOURCE = "sawhorse-places";

/** The places as the library takes them, each with its number in the list. */
const dataOf = (places: readonly Place[]): FeatureCollection => ({
  type: "FeatureCollection",
  features: places.map(({ at }, n) => ({
    type: "Feature",
    properties: { n },
    geometry: { type: "Point", coordinates: pointOf(at) },
  })),
});

/** A pin, with what it tells when it is pressed. */
const one = (place: Place) => {
  const made = button("m-pin", "", place.title);
  const marker = new Marker({ element: made, anchor: "bottom" }).setLngLat(pointOf(place.at));
  const box = new Popup({ offset: 38 }).setDOMContent(about(place));
  return marker.setPopup(box);
};

/** The pins. Those that would lie on each other are one, with their number. */
function pins(map: Ground, say: Drawing["say"]) {
  let places: readonly Place[] = [];
  let shown = new Map<string, Marker>();
  const source = () => map.getSource<GeoJSONSource>(SOURCE);
  const many = (id: number, count: number, at: [number, number]) => {
    const made = button("m-many", String(count), `${count} ${say("places")}`);
    made.addEventListener("click", async () =>
      map.easeTo({ center: at, zoom: await source()!.getClusterExpansionZoom(id) }),
    );
    return new Marker({ element: made }).setLngLat(at);
  };
  const draw = () => {
    if (!source() || !map.isSourceLoaded(SOURCE)) return;
    const now = new Map<string, Marker>();
    const sight = map.getBounds(); // nobody should come by the keyboard to one that isn't seen
    for (const { properties, geometry } of map.querySourceFeatures(SOURCE)) {
      const { cluster_id: id, point_count: count, n } = properties as Record<string, number>;
      const key = id === undefined ? `one ${n}` : `many ${id} ${count}`;
      if (now.has(key)) continue;
      const at = (geometry as Point).coordinates as [number, number];
      if (!sight.contains(at)) continue;
      const had = shown.get(key);
      now.set(key, had ?? (id === undefined ? one(places[n!]!) : many(id, count!, at)).addTo(map));
    }
    for (const [key, marker] of shown) if (!now.has(key)) marker.remove();
    shown = now;
  };
  // A new style takes along what was added to the one before.
  map.on("style.load", () => {
    map.addSource(SOURCE, {
      type: "geojson",
      data: dataOf(places),
      cluster: true,
      clusterRadius: 44,
    });
    const paint = { "circle-opacity": 0 };
    map.addLayer({ id: SOURCE, type: "circle", source: SOURCE, paint });
  });
  map.on("render", draw);
  return (next: readonly Place[]) => {
    places = next;
    for (const marker of shown.values()) marker.remove();
    shown = new Map();
    source()?.setData(dataOf(places));
  };
}

/** The one pin that somebody puts somewhere. */
function onePin(map: Ground, onPick: (at: Position) => void, say: Drawing["say"]) {
  const made = button("m-pin", "", say("The place. Move it with the mouse or a finger."));
  const marker = new Marker({ element: made, anchor: "bottom", draggable: true });
  marker.on("dragend", () => onPick(placeOf(marker.getLngLat())));
  map.on("click", ({ lngLat }) => onPick(placeOf(lngLat)));
  return ([place]: readonly Place[]) => {
    if (!place) return void marker.remove();
    marker.setLngLat(pointOf(place.at)).addTo(map);
    if (!map.getBounds().contains(pointOf(place.at)) || map.getZoom() < 9)
      map.easeTo({ center: pointOf(place.at), zoom: Math.max(map.getZoom(), 15) });
  };
}

/** The looks of the library, once for all maps. */
let looks: Promise<unknown> | undefined;
const dressed = (href: string): Promise<unknown> =>
  (looks ??= new Promise((done, fail) => {
    const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href });
    link.addEventListener("load", done);
    link.addEventListener("error", fail);
    document.head.append(link);
  }));

/** Puts a map into the box. */
export async function drawMap(box: HTMLElement, drawing: Drawing) {
  const { style, parts, say, places, onMove, onPick } = drawing;
  await dressed(`${parts}/map.css`);
  setWorkerUrl(new URL(`${parts}/worker.js`, location.href).href);
  // A box of its own, for the library gives it a class that React would take away again.
  const container = document.createElement("div");
  container.className = "m-ground";
  box.append(container);
  const map = new Ground({
    container,
    style,
    bounds: boundsOf(drawing),
    fitBoundsOptions: { padding: 48, maxZoom: 15 },
    cooperativeGestures: true, // the page scrolls on, also over the map
    dragRotate: false,
    pitchWithRotate: false,
    locale: Object.fromEntries(Object.entries(WORDS).map(([name, text]) => [name, say(text)])),
    transformRequest: (url) => ({ url: new URL(url, location.href).href }),
  });
  // Styles name icons that their own set lacks. The map is right without them, and the log stays readable.
  map.setMissingStyleImageResolver((id) => void map.addImage(id, new ImageData(1, 1)));
  map.touchZoomRotate.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }));
  const here = new GeolocateControl({ fitBoundsOptions: { maxZoom: 14 } });
  map.addControl(here);
  if (onPick)
    here.on("geolocate", ({ coords }) =>
      onPick(placeOf({ lat: coords.latitude, lng: coords.longitude })),
    );
  const put = onPick ? onePin(map, onPick, say) : pins(map, say);
  put(places);
  if (onMove)
    map.on("moveend", () => {
      const near = placeOf(map.getCenter());
      onMove({ near, within: distance(near, placeOf(map.getBounds().getNorthEast())) });
    });
  return {
    put,
    look: (next: Drawing["style"]) => map.setStyle(next, { diff: false }),
    end: () => {
      map.remove();
      container.remove();
    },
  };
}
