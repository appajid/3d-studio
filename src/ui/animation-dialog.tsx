import { useEffect, useMemo, useRef, useState } from "react";
import { animatedObjects, animationDuration, initialPose, maxAnimationKeys, maxAnimationScale, maxAnimationTimeMs,
  maxAnimationTracks, minAnimationScale, poseAngles, poseRotation, type AnimationKey, type AnimationPose, type AnimationTrack } from "../create/animation";
import { localDimensions, maxTranslationMm, type ObjectNode, type Vec3 } from "../create/design";
import type { MeshData } from "../geometry/mesh";
import { NumericField } from "./numeric-field";
import { Viewport, type View } from "./viewport";

const axes = ["X", "Y", "Z"] as const;
const units = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
const timestamp = (time: number) => `${(time / 1000).toFixed(3)} s`;
const noKeys: readonly AnimationKey[] = [];

function timelineBounds(objects: ObjectNode[], tracks: readonly AnimationTrack[]) {
  if (!objects.length) return undefined;
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const object of objects) {
    const track = tracks.find(item => item.objectId === object.id);
    const dimensions = localDimensions(object);
    const shear = 1 + (object.transform.shear?.reduce((sum, value) => sum + Math.abs(value), 0) ?? 0);
    const radius = Math.hypot(...dimensions.map((width, i) => width * object.transform.scale[i])) * shear / 2;
    for (const pose of track?.keys ?? [initialPose(object.transform)]) {
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis], pose.positionMm[axis] - pose.scaleFactor * radius);
        max[axis] = Math.max(max[axis], pose.positionMm[axis] + pose.scaleFactor * radius);
      }
    }
  }
  return { min, max };
}

export function AnimationDialog({ objects, tracks, meshes, plate, diameter, initialId, saveKey, removeKey, close }: {
  objects: ObjectNode[]; tracks: readonly AnimationTrack[]; meshes: Record<string, MeshData>; plate: Vec3; diameter?: number;
  initialId?: string | null; saveKey: (id: string, key: AnimationKey) => void;
  removeKey: (id: string, timeMs: number) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [objectId, setObjectId] = useState(initialId && objects.some(item => item.id === initialId)
    ? initialId : tracks.find(track => objects.some(item => item.id === track.objectId))?.objectId ?? objects[0]?.id ?? "");
  const object = objects.find(item => item.id === objectId);
  const keys = tracks.find(track => track.objectId === objectId)?.keys ?? noKeys;
  const duration = animationDuration(tracks);
  const initialKey = keys[0];
  const [keyTime, setKeyTime] = useState(initialKey?.timeMs ?? 0);
  const [pose, setPose] = useState<AnimationPose>(() => initialKey ?? (object ? initialPose(object.transform)
    : { positionMm: [0, 0, 0], rotation: [0, 0, 0, 1], scaleFactor: 1 }));
  const [angles, setAngles] = useState(() => poseAngles(pose.rotation));
  const [rawCursor, setRawCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [issue, setIssue] = useState("");
  const playFrom = useRef(0);
  const time = Math.min(rawCursor, duration);
  const [command, setCommand] = useState<{ view: View; nonce: number }>({ view: "fit", nonce: 0 });
  const bounds = useMemo(() => timelineBounds(objects, tracks), [objects, tracks]);
  const preview = useMemo(() => animatedObjects(objects, tracks, time), [objects, tracks, time]);
  const selectedPreview = preview.find(item => item.id === objectId);
  const present = keys.some(key => key.timeMs === keyTime);
  const atCapacity = !present && (keys.length >= maxAnimationKeys || (!keys.length && tracks.length >= maxAnimationTracks));

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (!playing) return;
    const start = performance.now() - playFrom.current;
    let frame = 0;
    function tick(now: number) {
      const next = Math.min(duration, Math.round(Math.max(0, now - start)));
      setRawCursor(next);
      if (next < duration) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [duration, playing]);

  function seek(value: number) {
    setPlaying(false);
    setRawCursor(value);
  }
  function selectPose(value: AnimationPose) {
    setPose(value);
    setAngles(poseAngles(value.rotation));
    setIssue("");
  }
  function loadKey(key: AnimationKey) {
    setKeyTime(key.timeMs);
    selectPose(key);
    seek(key.timeMs);
  }
  function changeObject(id: string) {
    const next = objects.find(item => item.id === id);
    if (!next) return;
    setObjectId(id);
    const first = tracks.find(track => track.objectId === id)?.keys[0];
    if (first) loadKey(first);
    else { setKeyTime(0); selectPose(initialPose(next.transform)); seek(0); }
  }
  function save() {
    if (!object || object.locked || atCapacity) return;
    if (dialog.current?.querySelector('[aria-invalid="true"]')) {
      setIssue("Enter valid keyframe values.");
      return;
    }
    saveKey(object.id, { positionMm: pose.positionMm, rotation: poseRotation(angles), scaleFactor: pose.scaleFactor, timeMs: keyTime });
    seek(keyTime);
    setIssue("");
  }

  return <dialog ref={dialog} className="exploded-view-dialog animation-dialog" aria-labelledby="animation-title"
    onKeyDown={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); close(); }}>
    <h2 id="animation-title">Keyframe animation</h2>
    <div className="animation-layout">
      <div>
        <section className="exploded-view-canvas" aria-label="Animation preview">
          <Viewport command={command} objects={preview} meshes={meshes} selected={null} plate={plate}
            diameter={diameter} framingBounds={bounds} designColors onSelect={() => undefined} />
        </section>
        <div className="animation-playback">
          <button type="button" disabled={!duration} onClick={() => {
            if (playing) { setPlaying(false); return; }
            playFrom.current = time >= duration ? 0 : time;
            setPlaying(true);
          }}>{playing ? "Pause" : "Play"}</button>
          <button type="button" disabled={!playing && time === 0} onClick={() => seek(0)}>Stop</button>
          <button type="button" onClick={() => setCommand(current => ({ view: "fit", nonce: current.nonce + 1 }))}>Fit preview</button>
          <output aria-label="Playback time">{timestamp(time)} / {timestamp(duration)}</output>
        </div>
        <input className="animation-scrubber" type="range" aria-label="Animation timeline" min={0} max={duration} step={1}
          disabled={!duration} value={time} aria-valuetext={timestamp(time)} onChange={event => seek(event.currentTarget.valueAsNumber)} />
        {selectedPreview && <p className="animation-readout">
          Preview position {selectedPreview.transform.translationMm.map(units.format).join(", ")} mm
        </p>}
      </div>
      <div className="animation-editor">
        <label className="print-field">Animated object
          <select disabled={playing} value={objectId} onChange={event => changeObject(event.currentTarget.value)}>
            {objects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <div className="animation-keys" role="group" aria-label="Saved keyframes">
          {keys.map(key => <button type="button" key={key.timeMs} disabled={playing} aria-pressed={key.timeMs === keyTime}
            onClick={() => loadKey(key)}>{timestamp(key.timeMs)}</button>)}
          {!keys.length && <p>No keyframes for this object.</p>}
        </div>
        {object?.locked && <p>Unlock this object in Design to edit its keyframes.</p>}
        {object && !object.locked && <fieldset disabled={playing}>
          <legend>Keyframe pose</legend>
          <NumericField label="Key time (s)" value={keyTime / 1000} min={0} max={maxAnimationTimeMs / 1000}
            onCommit={value => setKeyTime(Math.round(value * 1000))} />
          <div className="animation-fields">
            {axes.map((axis, index) => <NumericField key={axis} label={`Position ${axis} (mm)`} quantity="length"
              value={pose.positionMm[index]} min={-maxTranslationMm} max={maxTranslationMm} onCommit={value => {
                const positionMm = [...pose.positionMm] as Vec3;
                positionMm[index] = value;
                setPose({ ...pose, positionMm });
              }} />)}
            {axes.map((axis, index) => <NumericField key={axis} label={`Rotation ${axis} (°)`} quantity="angle"
              value={angles[index]} min={-360} max={360} onCommit={value => {
                const next = [...angles] as Vec3;
                next[index] = value;
                setAngles(next);
              }} />)}
          </div>
          <NumericField label="Scale (%)" value={pose.scaleFactor * 100}
            min={minAnimationScale * 100} max={maxAnimationScale * 100}
            onCommit={value => setPose({ ...pose, scaleFactor: value / 100 })} />
          <div className="animation-playback">
            <button type="button" onClick={() => selectPose(initialPose(object.transform))}>Use design pose</button>
            <button type="button" className="primary" disabled={atCapacity} onClick={save}>{present ? "Update keyframe" : "Add keyframe"}</button>
            <button type="button" disabled={!present} onClick={() => removeKey(object.id, keyTime)}>Delete keyframe</button>
          </div>
          {atCapacity && <p role="status">This timeline has reached its keyframe or track limit.</p>}
          {issue && <p role="status">{issue}</p>}
        </fieldset>}
      </div>
    </div>
    <div className="dialog-buttons"><button type="button" onClick={close}>Close timeline</button></div>
  </dialog>;
}
