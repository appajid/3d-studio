import { useState } from "react";
import { inspectionMaterials, type DesignMaterial } from "../create/material-mass";
import { partCatalog, type PartKind } from "../create/parts";
import { starterPresets } from "../create/starter-presets";
import type { SavedComponent } from "../library/design-assets";
import { ShapeIcon, catalogIconColor } from "./catalog-icon";

const componentCategories = ["All components", "Saved components", "Starter designs", "Hardware", "Generators"] as const;
const parts = (Object.keys(partCatalog) as PartKind[]).map(kind => ({
  kind, category: partCatalog[kind].category, name: kind === "hingeLeafA" ? "Hinge" : partCatalog[kind].name,
}));
const materials = Object.entries(inspectionMaterials) as [DesignMaterial, typeof inspectionMaterials[DesignMaterial]][];
type Starter = typeof starterPresets[number];

export function DesignAssets({ components, libraryError, disabled, comparison, slotsLeft, canSave, selectionName, canApply,
  material, insertPart, insertStarter, insertSaved, saveComponent, applyMaterial, assetSourceEditing, editSource, refreshSource }: {
  components: SavedComponent[];
  assetSourceEditing: boolean;
  editSource: (component: SavedComponent) => void;
  refreshSource: (assetId: string) => void;
  libraryError: string;
  disabled: boolean;
  comparison: boolean;
  slotsLeft: number;
  canSave: boolean;
  selectionName?: string;
  canApply: boolean;
  material?: DesignMaterial;
  insertPart: (kind: PartKind) => void;
  insertStarter: (starter: Starter) => void;
  insertSaved: (component: SavedComponent, linked?: boolean) => void;
  saveComponent: (label: string) => void;
  applyMaterial: (material: DesignMaterial) => void;
}) {
  const [section, setSection] = useState<"components" | "materials">("components");
  const [category, setCategory] = useState<typeof componentCategories[number]>("All components");
  const [query, setQuery] = useState("");
  const [label, setLabel] = useState<string>();
  const name = label ?? selectionName ?? "";
  const match = (value: string) => value.toLowerCase().includes(query.trim().toLowerCase());
  const shows = (value: string) => category === "All components" || category === value;
  const matchingParts = parts.filter(part => shows(part.category) && match(part.name));
  const matchingStarters = starterPresets.filter(starter => shows("Starter designs") && match(starter.name));
  const matchingSaved = components.filter(item => shows("Saved components") && match(item.name));
  const matchingMaterials = materials.filter(([, entry]) => match(entry.label));
  return <section className="design-assets" aria-label="Assets">
    <div className="design-library-switch" role="group" aria-label="Asset type">
      <button type="button" aria-pressed={section === "components"} onClick={() => { setSection("components"); setQuery(""); }}>Components</button>
      <button type="button" aria-pressed={section === "materials"} onClick={() => { setSection("materials"); setQuery(""); }}>Materials</button>
    </div>
    <label className="text-field shape-search">Search {section}
      <input type="search" value={query} onChange={event => setQuery(event.currentTarget.value)} />
    </label>
    {section === "components" ? <>
      <label className="print-field">Component category
        <select value={category} onChange={event => setCategory(event.currentTarget.value as typeof category)}>
          {componentCategories.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>
      <div className="asset-items">
        {matchingSaved.map(item => <div key={item.id} className="asset-linked-entry">
          <button type="button" disabled={disabled || assetSourceEditing || slotsLeft < item.objectCount}
            title={`Insert an independent copy · ${item.objectCount} editable objects`}
            aria-label={`Insert ${item.name}`} onClick={() => insertSaved(item)}>
            <ShapeIcon shape="box" colorKey={item.id} starter /><span>{item.name}<small>Saved component · rev {item.revision ?? 1}</small></span>
          </button>
          <button type="button" disabled={disabled || assetSourceEditing || slotsLeft < item.objectCount}
            aria-label={`Insert linked ${item.name}`} onClick={() => insertSaved(item, true)}>Insert linked</button>
          {!assetSourceEditing && <div className="asset-source-actions">
            <button type="button" disabled={disabled} aria-label={`Edit source for ${item.name}`}
              onClick={() => editSource(item)}>Edit source</button>
            <button type="button" disabled={disabled} aria-label={`Refresh linked copies of ${item.name}`}
              onClick={() => refreshSource(item.id)}>Refresh linked copies</button>
          </div>}
        </div>)}
        {matchingParts.map(part => <button type="button" key={part.kind}
          disabled={disabled || slotsLeft < (part.kind === "hingeLeafA" ? 3 : 1)}
          aria-label={`Configure ${part.name}`} onClick={() => insertPart(part.kind)}>
          <span className={`part-silhouette ${part.kind}`} style={catalogIconColor(part.kind)} aria-hidden="true" />
          <span>{part.name}<small>Parametric part</small></span>
        </button>)}
        {matchingStarters.map(starter => <button type="button" key={starter.id}
          disabled={disabled || slotsLeft <= starter.members.length}
          aria-label={`Insert ${starter.name}`} onClick={() => insertStarter(starter)}>
          <ShapeIcon shape={starter.members[0].primitive} colorKey={starter.id} starter />
          <span>{starter.name}<small>Starter design</small></span>
        </button>)}
      </div>
      {!matchingSaved.length && !matchingParts.length && !matchingStarters.length &&
        <p role="status">{category === "Saved components" && !query.trim() ? "No saved components yet." : "No components match this search."}</p>}
      {libraryError && <p role="alert">{libraryError}</p>}
      <form className="asset-save" onSubmit={event => {
        event.preventDefault();
        if (!disabled && !comparison && canSave && name.trim()) saveComponent(name);
      }}>
        <label className="text-field">Component name
          <input value={name} maxLength={80} onChange={event => setLabel(event.currentTarget.value)} />
        </label>
        <button type="submit" disabled={disabled || comparison || !canSave || !name.trim()}>Save selection as component</button>
        {!canSave && <p>Select an object or group to save an editable copy to this device.</p>}
      </form>
    </> : <>
      <p>Design materials set a color and the nominal density used in Inspect.</p>
      {!canApply && <p>Select an unlocked solid to apply a material.</p>}
      <div className="asset-items">
        {matchingMaterials.map(([id, entry]) => <button type="button" key={id} aria-label={`Apply ${entry.label}`}
          disabled={disabled || !canApply} aria-pressed={material === id} onClick={() => applyMaterial(id)}>
          <span className="asset-swatch" style={{ backgroundColor: entry.color }} aria-hidden="true" />
          <span>{entry.label}<small>{entry.density} g/cm³</small></span>
        </button>)}
      </div>
      {!matchingMaterials.length && <p role="status">No materials match this search.</p>}
    </>}
  </section>;
}
