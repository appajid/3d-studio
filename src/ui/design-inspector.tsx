import { inspectionMaterials } from "../create/material-mass";
import { finishEdges, maxFinishSteps, maxInsideFillet, maxOutsideRound, type SolidFinish } from "../create/solid-finish";
import { maxShear } from "../create/affine";
import { maxRoundSteps } from "../create/rounded-primitive";
import { useEffect, useState } from "react";
import { minimumDesignOpacity, setDesignOpacity, transparentDesignOpacity, validDesignColor } from "../create/appearance";
import { validShapeText } from "../create/catalog-shapes";
import { Euler, MathUtils, Quaternion } from "three";
import { localDimensions, maxTranslationMm, objectKind, shapeControl, type ObjectNode, type Vec3 } from "../create/design";
import { dimensionRange, moveObjectBy, resizeObject } from "../create/precision";
import type { Placement } from "../prepare/plate";
import type { AlignmentAxes } from "../create/workplane";
import { DesignAlignment } from "./design-alignment";
import { DesignPattern } from "./design-pattern";
import type { MirrorAxis, PatternAxis } from "../create/pattern";
import { NumericField } from "./numeric-field";
import { From, useLevel } from "./level";

const axes = ["X", "Y", "Z"] as const;
const colorSwatches = [
  ["Red", "#cf423b"], ["Orange", "#e68c3a"], ["Yellow", "#eacf47"], ["Green", "#3f995f"],
  ["Teal", "#2f9c9d"], ["Blue", "#4279c7"], ["Purple", "#885eb2"], ["Pink", "#ce6d98"],
  ["White", "#f5f5f5"], ["Grey", "#808080"], ["Black", "#242424"],
];

type Actions = {
  remove: () => void; duplicate: () => void; duplicateInPlace: () => void; repeatDuplicate?: () => void; availableCopies: number; place: (mode: Placement) => void;
  mirror: (axis: MirrorAxis) => void; pattern: (axis: PatternAxis, count: number, spacing: number) => void;
  references: ObjectNode[]; align: (referenceId: string, axes: AlignmentAxes) => void;
};

export function DesignInspector({ object, update, defaultColor, setGroupColorMode, actions, changeRole, editSketch, editPart, addLid, addNut, editRevolve, editSweep, editLoft, editEdges, editDabbleRecipe, updateFinish }: {
  object: ObjectNode; update: (object: ObjectNode) => void; defaultColor: string; setGroupColorMode?: (useMembers: boolean) => void; actions?: Actions; changeRole?: (hole: boolean) => void; editSketch?: () => void; editPart?: () => void; addLid?: () => void; addNut?: () => void; editRevolve?: () => void; editSweep?: () => void; editLoft?: () => void; editEdges?: () => void; editDabbleRecipe?: () => void; updateFinish?: (finish: SolidFinish) => void;
}) {
  const { more } = useLevel();
  const [name, setName] = useState(object.name);
  const color = object.color ?? defaultColor;
  const opacity = object.opacityPercent ?? 100;
  const [colorEntry, setColorEntry] = useState(color);
  useEffect(() => { setColorEntry(color); }, [color]);
  function setColor(value?: string) {
    const { color: previous, ...rest } = object;
    if (value !== previous) update(value ? { ...rest, color: value } : rest);
  }
  function commitColor() {
    const value = colorEntry.trim().toLowerCase();
    if (validDesignColor(value) && value !== color.toLowerCase()) setColor(value);
    else setColorEntry(color);
  }
  const [keepProportions, setProportional] = useState(false);
  const proportional = Boolean(object.group) || keepProportions;
  const [offset, setOffset] = useState<Vec3>([0, 0, 0]);
  const transform = object.transform;
  const sourceDimensions = localDimensions(object);
  const finish = object.group?.finish;
  const shape = object.source.kind === "primitive" ? object.source : undefined;
  const control = shape && shapeControl(shape.primitive);
  const textParameter = shape?.primitive === "text" ? shape.parameters.text : undefined;
  const [label, setLabel] = useState(textParameter ?? "");
  useEffect(() => { setLabel(textParameter ?? ""); }, [textParameter]);
  const rotation = new Euler().setFromQuaternion(new Quaternion(...transform.rotation), "XYZ")
    .toArray().slice(0, 3).map(value => MathUtils.radToDeg(Number(value)));
  const axesForDimensions = ["Width (X)", "Depth (Y)", "Height (Z)"];
  function setPosition(axis: number, value: number) {
    const translationMm: Vec3 = [...transform.translationMm];
    translationMm[axis] = value;
    update({ ...object, transform: { ...transform, translationMm } });
  }
  function setRotation(axis: number, value: number) {
    const next = rotation.map(MathUtils.degToRad) as Vec3;
    next[axis] = MathUtils.degToRad(value);
    const quaternion = new Quaternion().setFromEuler(new Euler(...next, "XYZ")).normalize();
    update({ ...object, transform: { ...transform, rotation: quaternion.toArray() } });
  }
  return <>
    <div className="inspector-title"><span className="object-kind">{objectKind(object)}</span><h2>{object.name}</h2></div>
    <label className="text-field">Object name
      <input maxLength={80} value={name} onChange={event => setName(event.target.value)} onBlur={() => {
        const value = name.trim() || object.name;
        setName(value);
        if (value !== object.name) update({ ...object, name: value });
      }} onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
    </label>
    {finish && updateFinish && <fieldset className="group-tools">
      <legend>Legacy edge treatments</legend>
      <label className="print-field">Outside edges
        <select value={finish.edges} onChange={event => updateFinish({ ...finish, edges: event.currentTarget.value as SolidFinish["edges"] })}>
          {finishEdges.map((edges, index) => <option key={edges} value={edges}>
            {["All edges", "Upper edges", "Top rim", "Bottom rim", "Upright edges"][index]}
          </option>)}
        </select>
      </label>
      <label className="print-field">Treatment style
        <select value={finish.style} onChange={event => updateFinish({ ...finish, style: event.currentTarget.value as SolidFinish["style"] })}>
          <option value="round">Round</option><option value="bevel">Bevel</option>
        </select>
      </label>
      <NumericField label="Outside radius" value={finish.outsideMm} quantity="length" min={0} max={maxOutsideRound}
        onCommit={outsideMm => updateFinish({ ...finish, outsideMm })} />
      <NumericField label="Inside fillet" value={finish.insideMm} quantity="length" min={0} max={maxInsideFillet}
        onCommit={insideMm => updateFinish({ ...finish, insideMm })} />
      {finish.style === "round" && <NumericField label="Treatment steps" min={1} max={maxFinishSteps} integer value={finish.steps}
        onCommit={steps => updateFinish({ ...finish, steps })} />}
    </fieldset>}
    {editEdges && <button type="button" className="edge-button" onClick={editEdges}>{more ? "Edge treatment" : "Round the edges"}</button>}
    {editLoft && <button type="button" onClick={editLoft}>Edit loft</button>}
    {editSweep && <button type="button" onClick={editSweep}>Edit sweep</button>}
    {editRevolve && <button type="button" onClick={editRevolve}>Edit revolved profile</button>}
    {editPart && <button type="button" onClick={editPart}>Edit part parameters</button>}
    {addLid && <button type="button" onClick={addLid}>Add matching lid</button>}
    {addNut && <button type="button" onClick={addNut}>Add matching nut</button>}
    {editSketch && <button type="button" onClick={editSketch}>Edit sketch and extrusion</button>}
    {changeRole && <label className="print-field">{more ? "Shape role" : "Use this shape as"}
      <select value={object.role ?? "solid"} onChange={event => changeRole(event.target.value === "hole")}>
        <option value="solid">Solid</option><option value="hole">Hole</option>
      </select>
    </label>}
    {changeRole && object.role === "hole" && <p className="design-entry-hint">A hole cuts material from solids in its group.</p>}
    {object.role !== "hole" && <fieldset className="design-color">
      <legend>Appearance</legend>
      {object.designMaterial && <p className="design-entry-hint">Design material · {inspectionMaterials[object.designMaterial].label}</p>}
      {setGroupColorMode && <label className="design-proportions">
        <input type="checkbox" checked={object.colorMode === "members"}
          onChange={event => setGroupColorMode(event.currentTarget.checked)} />
        Use member colors
      </label>}
      <div className="design-color-swatches" role="group" aria-label="Color presets">
        {colorSwatches.map(([name, hex]) => <button key={hex} type="button" aria-label={name} title={name}
          aria-pressed={hex === color.toLowerCase()} style={{ backgroundColor: hex }} onClick={() => setColor(hex)} />)}
      </div>
      <From level="intermediate"><label className="text-field">{object.colorMode === "members" ? "Cut face color (hex)" : "Object color (hex)"}
        <input value={colorEntry} maxLength={7} spellCheck={false} onChange={event => setColorEntry(event.currentTarget.value)}
          onBlur={commitColor} onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
      </label>
      </From>
      {object.color && <button type="button" onClick={() => setColor()}>Reset color</button>}
      {more && actions && <div className="design-opacity">
        <button type="button" title="Toggle transparency (T)" aria-pressed={opacity < 100}
          onClick={() => update(setDesignOpacity(object, opacity === 100 ? transparentDesignOpacity : 100))}>Transparent</button>
        <NumericField label="Opacity (%)" value={opacity} min={minimumDesignOpacity} max={100} integer
          onCommit={value => update(setDesignOpacity(object, value))} />
      </div>}
    </fieldset>}
    {more && <p className="design-entry-hint">Enter exact values or expressions such as <code>1/4 in</code> and <code>20 + 5</code>.</p>}
    <fieldset><legend>Size <small>mm</small></legend><div className="inputs">
      {axesForDimensions.map((axis, index) => <NumericField key={axis} label={axis} quantity="length"
        value={sourceDimensions[index] * transform.scale[index]} {...dimensionRange(object, index, proportional)}
        onCommit={value => update(resizeObject(object, index, value, proportional))} />)}
    </div>
      <label className="design-proportions"><input type="checkbox" checked={proportional} disabled={Boolean(object.group)}
        onChange={event => setProportional(event.currentTarget.checked)} /> Keep proportions</label>
    </fieldset>
    {editDabbleRecipe && <button type="button" onClick={editDabbleRecipe}>Edit DabbleCAD shape</button>}
    {shape?.primitive === "text" && <label className="text-field">Model text
      <input value={label} maxLength={24} aria-invalid={!validShapeText(label)}
        onChange={event => setLabel(event.currentTarget.value.toUpperCase())}
        onBlur={() => {
          const value = label.trim();
          if (validShapeText(value)) {
            if (value !== textParameter) update({ ...object, source: { ...shape, parameters: { ...shape.parameters, text: value } } });
            setLabel(value);
          } else setLabel(textParameter ?? "");
        }} onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
      <small>Letters A–Z, numbers, spaces and hyphens.</small>
    </label>}
    {shape && control && !shape.edgeTreatment && !shape.rounding && <fieldset><legend>Shape</legend>
      <NumericField key={control.key} label={control.label} value={shape.parameters[control.key] ?? control.initial}
        min={control.min} max={control.max} integer
        onCommit={value => update({ ...object, source: { ...shape, parameters: { ...shape.parameters, [control.key]: value } } })} />
    </fieldset>}
    {shape?.rounding && <fieldset><legend>Rounded shape</legend>
      <NumericField label={shape.rounding.chamfer ? "Chamfer size" : "Corner radius"} quantity="length"
        value={shape.rounding.radiusMm} min={0} max={1000}
        onCommit={radiusMm => update({ ...object, source: { ...shape, rounding: { ...shape.rounding!, radiusMm } } })} />
      {!shape.rounding.chamfer && <NumericField label="Rounding steps" value={shape.rounding.steps} min={1}
        max={maxRoundSteps} integer
        onCommit={steps => update({ ...object, source: { ...shape, rounding: { ...shape.rounding!, steps } } })} />}
    </fieldset>}
    {transform.shear && <fieldset><legend>Shear</legend><div className="inputs">
      {["X by Y", "X by Z", "Y by Z"].map((label, index) => <NumericField key={label} label={label}
        value={transform.shear![index]} min={-maxShear} max={maxShear}
        onCommit={value => {
          const shear: Vec3 = [...transform.shear!];
          shear[index] = value;
          update({ ...object, transform: { ...transform, shear } });
        }} />)}
    </div></fieldset>}
    <fieldset><legend>Position <small>mm</small></legend><div className="inputs">
      {axes.map((axis, index) => <NumericField key={axis} label={`Position ${axis}`} quantity="length"
        value={transform.translationMm[index]} min={-maxTranslationMm} max={maxTranslationMm}
        onCommit={value => setPosition(index, value)} />)}
    </div></fieldset>
    {more && <details className="print-resolved design-offset">
      <summary>Move by an exact distance</summary>
      <div className="inputs">{axes.map((axis, index) => <NumericField key={axis} label={`Offset ${axis}`} quantity="length"
        value={offset[index]} min={-maxTranslationMm - transform.translationMm[index]}
        max={maxTranslationMm - transform.translationMm[index]}
        onCommit={value => setOffset(previous => {
          const next: Vec3 = [...previous]; next[index] = value; return next;
        })} />)}</div>
      <button type="button" disabled={offset.every(value => value === 0) ||
        offset.some((value, index) => Math.abs(value + transform.translationMm[index]) > maxTranslationMm)}
        onClick={() => {
          update(moveObjectBy(object, offset));
          setOffset([0, 0, 0]);
        }}>Apply offset</button>
    </details>}
    <fieldset><legend>Rotation <small>degrees</small></legend><div className="inputs">
      {axes.map((axis, index) => <NumericField key={axis} label={`Rotation ${axis}`} quantity="angle"
        value={rotation[index]} min={-360} max={360} onCommit={value => setRotation(index, value)} />)}
    </div></fieldset>
    {actions && <>
    {more && actions.references.length > 0 && <DesignAlignment objects={actions.references} align={actions.align} />}
    {more && <DesignPattern availableCopies={actions.availableCopies} mirror={actions.mirror} pattern={actions.pattern} />}
    <div className="design-actions">
      <button type="button" onClick={() => actions.place("center")}>Center on plate</button>
      <button type="button" onClick={() => actions.place("drop")}>Drop onto plate</button>
      <button type="button" disabled={actions.availableCopies < 1} onClick={actions.duplicate}>Duplicate object</button>
      {more && <button type="button" title="Cmd or Ctrl + Shift + D" disabled={actions.availableCopies < 1}
        onClick={actions.duplicateInPlace}>Duplicate in place</button>}
      {actions.repeatDuplicate && <button type="button" title="Cmd or Ctrl + D" disabled={actions.availableCopies < 1}
        onClick={actions.repeatDuplicate}>Repeat duplicate</button>}
    </div>
    <button className="remove" onClick={actions.remove}>Delete object</button>
    </>}
  </>;
}

