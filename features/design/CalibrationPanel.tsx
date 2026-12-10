"use client";

import { useRef, useState, type RefObject } from "react";
import { Button, cn } from "@/components/ui";
import type { Parameter } from "@/lib/types";

/** "wall_thickness" → "Wall Thickness". */
const formatName = (name: string) =>
	name
		.split(/[_\s]+/)
		.filter(Boolean)
		.map((word) => word[0].toUpperCase() + word.slice(1))
		.join(" ");

/** A staged edit: a new value, or null to return the parameter to its default. */
type Staged = Record<string, number | null>;

const without = <T,>(record: Record<string, T>, key: string) =>
	Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));

const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));

/** Whether a staged edit would change the parameter as the server has it. */
const differs = (parameter: Parameter, edit: number | null) =>
	edit === null ? parameter.set : !same(edit, parameter.value);

/** Decimals worth showing for a slider step: 0.04 → 2, 1 → 0. */
const decimalsFor = (step: number) => Math.min(4, Math.max(0, Math.ceil(-Math.log10(step))));

const formatValue = (value: number, decimals: number) => String(Number(value.toFixed(decimals)));

/** The slider's whole track as one gradient. In range, the part left of the
 *  thumb is filled. Out of range the thumb pins to the near end and the
 *  track spans the viable range plus the overshoot: the viable part stays
 *  filled and the overshoot shows in red, sized by how far past it is. */
function trackStyle(value: number, min: number, max: number): React.CSSProperties {
	const fill = "var(--track-fill)";
	const rest = "var(--track-rest)";
	const over = "var(--track-over)";
	let track: string;
	if (value > max) {
		const at = ((max - min) / (value - min)) * 100;
		track = `linear-gradient(to right, ${fill} ${at}%, ${over} ${at}%)`;
	} else if (value < min) {
		const at = ((min - value) / (max - value)) * 100;
		track = `linear-gradient(to right, ${over} ${at}%, ${fill} ${at}%)`;
	} else {
		const at = ((value - min) / (max - min)) * 100;
		track = `linear-gradient(to right, ${fill} ${at}%, ${rest} ${at}%)`;
	}
	return { "--track": track } as React.CSSProperties;
}

/** Where a value sits along the slider, as a CSS left offset that matches
 *  the thumb's travel (its 12px width keeps 6px clear of each end). Out of
 *  range, the track spans the viable range plus the overshoot (trackStyle),
 *  so the domain grows to the shown value and the marker scales with it. */
function markerLeft(at: number, shown: number, min: number, max: number): string {
	const lo = Math.min(min, shown);
	const hi = Math.max(max, shown);
	const t = (Math.min(hi, Math.max(lo, at)) - lo) / (hi - lo);
	return `calc(6px + ${t} * (100% - 12px))`;
}

/** One parameter row: the name with a changed marker, reset and guide
 *  controls, then a slider over the viable range with a numeric companion
 *  input and the unit. Both controls only stage the value — nothing is sent
 *  until the panel's Apply. The number input takes any value, including one
 *  outside the viable range; the slider then pins to that end and its track
 *  shows the overshoot in red. The row is a `data-param` element: hovering
 *  it previews its guides (the workspace decides which row the pointer
 *  previews), and clicking it selects them, framed by a border; clicking the
 *  selected row outside its controls deselects it. */
function ParameterRow({
	parameter,
	edit,
	misfit,
	disabled,
	onStage,
	selected,
	previewed,
	hasGuides,
	onSelect,
	onShowGuideCamera,
}: {
	parameter: Parameter;
	/** The staged edit, if any (null: back to the default). */
	edit: number | null | undefined;
	/** Why Forge rejected this value on the last Apply. */
	misfit: string | undefined;
	disabled: boolean;
	/** Stages a value (null: the default); staging the server's own state
	 *  drops the edit. */
	onStage: (edit: number | null) => void;
	selected: boolean;
	previewed: boolean;
	hasGuides: boolean;
	onSelect: (name: string | null) => void;
	/** Reframes the viewport on this parameter's guide (button click only —
	 *  a row click only selects). */
	onShowGuideCamera?: (name: string) => void;
}) {
	const { min, max, unit, kind } = parameter;
	const boundedMax = Math.max(max, min + 0.1);
	// Integers step whole units; lengths/angles/scalars allow the backend's
	// full precision, so the slider stays fine.
	const step = kind === "integer" ? 1 : (boundedMax - min) / 1000;
	const decimals = decimalsFor(step);
	const value = edit === undefined ? parameter.value : edit === null ? parameter.default : edit;
	const changed = edit !== undefined;
	const below = value < min;
	const above = value > boundedMax;
	// The raw text while the number field is being edited, so an empty or
	// half-typed entry survives every render.
	const [text, setText] = useState<string | null>(null);
	const inputRef = useRef<HTMLInputElement>(null);

	const stage = (next: number) => {
		const v = kind === "integer" ? Math.round(next) : next;
		onStage(v);
	};

	const note = misfit
		? misfit
		: below
			? `Below the viable range (min ${formatValue(min, decimals)} ${unit.trim()})`
			: above
				? `Above the viable range (max ${formatValue(max, decimals)} ${unit.trim()})`
				: null;

	return (
		<div
			data-param={parameter.name}
			className={cn(
				"flex cursor-pointer flex-col gap-0.5 rounded-xl border px-2.5 py-1.5 transition-colors",
				selected ? "border-accent" : "border-transparent",
				previewed && "bg-surface-2",
			)}
			onClick={(e) => {
				// Using a control in the selected row keeps it selected.
				const control = e.target instanceof Element && e.target.closest("input, button") !== null;
				onSelect(selected && !control ? null : parameter.name);
			}}
		>
			<div className="flex items-center justify-between gap-2">
				<span className="flex min-w-0 items-center gap-1.5">
					{/* The changed marker: a staged value waiting for Apply. */}
					{changed ? (
						<span
							className="size-1.5 shrink-0 rounded-full bg-warning"
							title="Changed — click Apply to rebuild the model"
						/>
					) : null}
					<span
						className={`min-w-0 truncate text-[13px] leading-snug ${changed ? "font-medium text-foreground" : "text-muted"}`}
						title={parameter.description}
					>
						{formatName(parameter.name)}
					</span>
				</span>
				<span className="flex shrink-0 items-center justify-end gap-1">
					{!same(value, parameter.default) ? (
						<button
							type="button"
							onClick={(e) => {
								e.stopPropagation();
								setText(null);
								onStage(null);
							}}
							disabled={disabled}
							title={`Back to the default (${formatValue(parameter.default, decimals)} ${unit.trim()})`}
							className="cursor-pointer rounded-full px-1.5 text-[11px] text-subtle transition-colors hover:bg-surface-3 hover:text-foreground disabled:opacity-40"
						>
							reset
						</button>
					) : null}
					{hasGuides ? (
						<button
							type="button"
							// Stop the row's click from selecting twice, then
							// select it and reframe the camera on the guide.
							onClick={(e) => {
								e.stopPropagation();
								onSelect(parameter.name);
								onShowGuideCamera?.(parameter.name);
							}}
							title="Show guides and frame them in the viewport"
							className={cn(
								"cursor-pointer rounded-full px-1.5 text-[11px] transition-colors hover:bg-surface-3 disabled:opacity-40",
								selected ? "font-medium text-accent" : "text-subtle hover:text-accent",
							)}
							disabled={disabled}
						>
							show guide
						</button>
					) : null}
				</span>
			</div>
			<div className="flex items-center gap-1.5">
				{/* While the value is unapplied, a tick marks where the applied
				    value sits, so the change reads as from → to. */}
				<div className="relative flex min-w-0 flex-1 items-center">
					<input
						type="range"
						className="forge-slider w-full"
						min={min}
						max={boundedMax}
						step={step}
						// Out of range, the thumb pins to the near end.
						value={Math.min(boundedMax, Math.max(min, value))}
						data-out={below || above ? "" : undefined}
						style={trackStyle(value, min, boundedMax)}
						disabled={disabled}
						onChange={(e) => {
							setText(null);
							stage(Number(Number(e.target.value).toFixed(decimals)));
						}}
					/>
					{changed ? (
						<span
							aria-hidden="true"
							className="pointer-events-none absolute top-1/2 z-[3] h-2.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted"
							style={{ left: markerLeft(parameter.value, value, min, boundedMax) }}
						/>
					) : null}
				</div>
				{/* A text input (inputMode decimal) instead of type=number: the
				    field must accept an empty or half-typed entry while editing.
				    Every parseable keystroke stages, unclamped. */}
				<input
					ref={inputRef}
					type="text"
					inputMode="decimal"
					className={cn(
						"forge-number w-16 shrink-0 rounded-lg bg-surface-3/70 px-1.5 py-0.5 text-right text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent",
						(below || above || misfit) && "text-danger ring-1 ring-danger",
					)}
					value={text ?? formatValue(value, decimals)}
					disabled={disabled}
					onChange={(e) => {
						setText(e.target.value);
						const parsed = Number(e.target.value.replace(",", "."));
						if (e.target.value.trim() !== "" && Number.isFinite(parsed)) stage(parsed);
					}}
					onBlur={() => setText(null)}
					onKeyDown={(e) => {
						if (e.key === "Enter" || e.key === "Escape") {
							e.preventDefault();
							inputRef.current?.blur();
						}
					}}
				/>
				{/* "w-6" is "deg"'s measured width at this 12px face — every
				    row reserves it so all sliders stay the same length. */}
				<span className="w-6 shrink-0 text-right text-[12px] text-subtle">
					{unit.trim()}
				</span>
			</div>
			{note ? <p className="text-[11px] leading-snug text-danger">{note}</p> : null}
		</div>
	);
}

/** Every calibratable parameter in one scrollable list. Sliders and typed
 *  values only stage changes — each changed row is marked and can be reset
 *  to its default — and one Apply sends them all in a single rebuild. A
 *  rejected or failed Apply keeps the staged values for another try.
 *  Hovering a row previews its guides, clicking selects them; "show guide"
 *  also frames them. */
export default function CalibrationPanel({
	parameters,
	disabled,
	onApply,
	selected,
	previewed,
	onSelect,
	listRef,
	onShowGuide,
	hasGuides,
	footer,
}: {
	parameters: Parameter[];
	disabled: boolean;
	/** Sends every staged value (null: back to the default); resolves to the
	 *  per-parameter reasons when Forge rejects them, else null. */
	onApply: (values: Staged) => Promise<Record<string, string> | null>;
	selected: string | null;
	previewed: string | null;
	onSelect: (name: string | null) => void;
	/** The row list, which the workspace's hover intent reads. */
	listRef: RefObject<HTMLDivElement | null>;
	onShowGuide: (name: string) => void;
	hasGuides: (name: string) => boolean;
	/** Renders under the panel; told whether staged edits await Apply. */
	footer: (unapplied: boolean) => React.ReactNode;
}) {
	const [staged, setStaged] = useState<Staged>({});
	const [misfits, setMisfits] = useState<Record<string, string>>({});
	// Once the server's values move (an accepted Apply, or a Forge turn),
	// drop every edit they now match. A rejected Apply moves nothing, so its
	// edits stay. Reset during render per react.dev's "adjusting state when a
	// prop changes" pattern; the signature is stable across re-renders.
	const signature = parameters.map((p) => `${p.name}=${p.value}${p.set ? "" : "~"}`).join(",");
	const [prevSignature, setPrevSignature] = useState(signature);
	if (prevSignature !== signature) {
		setPrevSignature(signature);
		setStaged((s) =>
			Object.fromEntries(
				Object.entries(s).filter(([name, edit]) => {
					const p = parameters.find((q) => q.name === name);
					return p !== undefined && differs(p, edit);
				}),
			),
		);
	}

	const stage = (parameter: Parameter, edit: number | null) => {
		setMisfits((m) => without(m, parameter.name));
		setStaged((s) =>
			differs(parameter, edit) ? { ...s, [parameter.name]: edit } : without(s, parameter.name),
		);
	};

	const count = Object.keys(staged).length;
	const apply = async () => {
		setMisfits({});
		setMisfits((await onApply(staged)) ?? {});
	};

	return (
		<div className="flex w-full min-w-0 flex-col gap-2 self-stretch rounded-2xl border border-border/70 bg-surface p-3 lg:flex-1">
			<h2 className="px-2 pt-1 text-sm font-medium text-muted">Sizes</h2>
			{/* Bottom padding keeps the last row's selection border clear of the
			    action bar when scrolled to the end. */}
			<div ref={listRef} className="flex flex-1 flex-col gap-0.5 overflow-y-auto pr-1 pb-2">
				{parameters.length === 0 && (
					<p className="px-2 text-sm text-subtle">Nothing to adjust on this design.</p>
				)}
				{parameters.map((parameter) => (
					<ParameterRow
						key={parameter.name}
						parameter={parameter}
						edit={staged[parameter.name]}
						misfit={misfits[parameter.name]}
						disabled={disabled}
						onStage={(edit) => stage(parameter, edit)}
						selected={selected === parameter.name}
						previewed={previewed === parameter.name}
						hasGuides={hasGuides(parameter.name)}
						onSelect={onSelect}
						onShowGuideCamera={onShowGuide}
					/>
				))}
			</div>
			{/* The action bar: what is pending above, then Apply on the left
			    and the footer's action on the right. Unapplied changes enable
			    Apply and hold the footer back, so one of them is live at a time. */}
			<div className="flex flex-col gap-2 border-t border-border/70 px-1 pt-2">
				<div className="flex min-h-5 items-center justify-between gap-2 text-xs text-subtle">
					<span className="flex items-center gap-1">
						{count === 0
							? "No unapplied changes"
							: `${count} unapplied change${count === 1 ? "" : "s"}`}
						{count > 0 && (
							<button
								type="button"
								onClick={() => {
									setStaged({});
									setMisfits({});
								}}
								disabled={disabled}
								className="cursor-pointer rounded-full px-1.5 text-[11px] text-subtle transition-colors hover:bg-surface-3 hover:text-foreground disabled:opacity-40"
							>
								discard
							</button>
						)}
					</span>
					<span>
						{parameters.filter((p) => p.set).length} of {parameters.length} set
					</span>
				</div>
				<div className="flex items-start justify-between gap-2">
					{parameters.length > 0 ? (
						<Button disabled={disabled || count === 0} onClick={() => void apply()}>
							Apply
						</Button>
					) : (
						<span />
					)}
					{footer(count > 0)}
				</div>
			</div>
		</div>
	);
}
