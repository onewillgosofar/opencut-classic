"use client";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import {
	Delete02Icon,
	MagicWand05Icon,
	MusicNote03Icon,
	TaskAdd02Icon,
	TextIcon,
	ViewIcon,
	ViewOffSlashIcon,
	VolumeHighIcon,
	VolumeOffIcon,
	Settings01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { OcShapesIcon, OcVideoIcon } from "@/components/icons";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useTimelineZoom } from "@/timeline/hooks/use-timeline-zoom";
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { useContainerSize } from "@/hooks/use-container-size";
import type { MediaTime } from "@/wasm";
import type {
	AudioElement,
	ElementDragView,
	DropTarget,
	SceneTracks,
	TimelineElement,
} from "@/timeline";
import { TimelineTrackContent } from "./timeline-track";
import { TimelinePlayhead } from "./timeline-playhead";
import { SelectionBox } from "@/selection/selection-box";
import { useBoxSelect } from "@/selection/hooks/use-box-select";
import { SnapIndicator } from "./snap-indicator";
import type { SnapPoint } from "@/timeline/snapping";
import type { TimelineTrack } from "@/timeline";
import {
	TIMELINE_SCROLLBAR_SIZE_PX,
	TIMELINE_CONTENT_TOP_PADDING_PX,
	TIMELINE_TRACK_GAP_PX,
	TIMELINE_TRACK_LABELS_COLUMN_WIDTH_PX,
	KEYFRAME_LANE_HEIGHT_PX,
} from "./layout";
import { useElementInteraction } from "@/timeline/hooks/element/use-element-interaction";
import {
	canTrackHaveAudio,
	canTrackBeHidden,
	getTimelineZoomMin,
	getTimelinePaddingPx,
} from "@/timeline";
import { timelineTimeToPixels } from "@/timeline/pixel-utils";
import {
	getTrackHeight,
	getCumulativeHeightBefore,
	getTotalTracksHeight,
} from "./track-layout";
import { SELECTED_TRACK_ROW_CLASS } from "./theme";
import {
	computeTrackExpansionHeight,
	getTrackExpandedRows,
	getPropertyLabel,
	type ExpandedRow,
} from "./expanded-layout";
import { TIMELINE_HORIZONTAL_WHEEL_STEP_PX } from "./interaction";
import { TimelineToolbar } from "./timeline-toolbar";
import { useElementSelection } from "@/timeline/hooks/element/use-element-selection";
import { useTimelineSeek } from "@/timeline/hooks/use-timeline-seek";
import { useTimelineDragDrop } from "@/timeline/hooks/use-timeline-drag-drop";
import { TimelineRuler } from "./timeline-ruler";
import {
	TimelineBookmarksRow,
	useBookmarkDrag,
} from "@/timeline/bookmarks/index";
import { useEdgeAutoScroll } from "@/timeline/hooks/use-edge-auto-scroll";
import { useInitialScrollBottom } from "@/timeline/hooks/use-initial-scroll-bottom";
import { useTimelineResize } from "@/timeline/hooks/use-timeline-resize";
import { useTimelineStore } from "@/timeline/timeline-store";
import { useEditor } from "@/editor/use-editor";
import { usePropertiesStore } from "@/components/editor/panels/properties/stores/properties-store";
import { useScrollPosition } from "@/timeline/hooks/use-scroll-position";
import { useTimelinePlayhead } from "@/timeline/hooks/use-timeline-playhead";
import { DragLine } from "./drag-line";
import { invokeAction } from "@/actions";
import {
	BatchCommand,
	DeleteElementsCommand,
	TracksSnapshotCommand,
	UpdateElementsCommand,
} from "@/commands";
import { resolveTimelineElementIntersections } from "./selection-hit-testing";
import { cn } from "@/utils/ui";
import {
	getLyricslopSectionRanges,
	getLyricslopTrackLabel,
	getVisibleTimelineTracks,
	isLyricslopAudioTrack,
	isLyricslopCueTrack,
} from "@/timeline/lyricslop-lane";
import {
	addMediaTime,
	maxMediaTime,
	mediaTime,
	minMediaTime,
	subMediaTime,
	TICKS_PER_SECOND,
	ZERO_MEDIA_TIME,
} from "@/wasm";
import type { Command } from "@/commands/base-command";
import { BASE_TIMELINE_PIXELS_PER_SECOND } from "@/timeline/scale";
import { generateUUID } from "@/utils/id";

const TRACKS_CONTAINER_MAX_HEIGHT = 800;
const FALLBACK_CONTAINER_WIDTH = 1000;
const TRACKS_CONTAINER_HEIGHT = { min: 0, max: TRACKS_CONTAINER_MAX_HEIGHT };
const LYRIC_SECTION_RAIL_HEIGHT_PX = 34;
const TRACK_ICONS: Record<TimelineTrack["type"], ReactNode> = {
	video: <OcVideoIcon className="text-muted-foreground size-4 shrink-0" />,
	text: (
		<HugeiconsIcon
			icon={TextIcon}
			className="text-muted-foreground size-4 shrink-0"
		/>
	),
	audio: (
		<HugeiconsIcon
			icon={MusicNote03Icon}
			className="text-muted-foreground size-4 shrink-0"
		/>
	),
	graphic: <OcShapesIcon className="text-muted-foreground size-4 shrink-0" />,
	effect: (
		<HugeiconsIcon
			icon={MagicWand05Icon}
			className="text-muted-foreground size-4 shrink-0"
		/>
	),
};

function cloneSceneTracks({ tracks }: { tracks: SceneTracks }): SceneTracks {
	return structuredClone(tracks);
}

export function Timeline() {
	const snappingEnabled = useTimelineStore((s) => s.snappingEnabled);
	const {
		selectedElements,
		clearElementSelection,
		setElementSelection,
		mergeElementsIntoSelection,
	} = useElementSelection();
	const editor = useEditor();
	const timeline = editor.timeline;
	const scene = useEditor((currentEditor) =>
		currentEditor.scenes.getActiveSceneOrNull(),
	);
	const tracks = useMemo<TimelineTrack[]>(
		() => getVisibleTimelineTracks({ scene }),
		[scene],
	);
	const lyricSectionRanges = useMemo(
		() => getLyricslopSectionRanges({ tracks }),
		[tracks],
	);
	const lyricSectionRailHeight =
		lyricSectionRanges.length > 0 ? LYRIC_SECTION_RAIL_HEIGHT_PX : 0;
	const handleCutLyricSection = useCallback(
		(section: ReturnType<typeof getLyricslopSectionRanges>[number]) => {
			if (!scene) return;

			const cueElements = scene.tracks.overlay.flatMap((track) =>
				track.type === "text"
					? track.elements
							.filter(
								(element) =>
									element.lyricslop?.role === "cue" &&
									element.lyricslop.instanceId === section.instanceId,
							)
							.map((element) => ({ track, element }))
					: [],
			);
			const retainedCues = cueElements.filter(
				({ element }) => element.lyricslop?.sectionId === section.sectionId,
			);
			if (retainedCues.length === 0) return;

			const deletedCues = cueElements
				.filter(
					({ element }) => element.lyricslop?.sectionId !== section.sectionId,
				)
				.map(({ track, element }) => ({
					trackId: track.id,
					elementId: element.id,
				}));
			const sectionDuration = subMediaTime({
				a: section.endTime,
				b: section.startTime,
			});
			const updates: Array<{
				trackId: string;
				elementId: string;
				patch: Partial<TimelineElement>;
			}> = retainedCues.map(({ track, element }) => ({
				trackId: track.id,
				elementId: element.id,
				patch: {
					startTime: subMediaTime({
						a: element.startTime,
						b: section.startTime,
					}),
				},
			}));

			for (const track of scene.tracks.audio) {
				for (const element of track.elements) {
					if (
						element.lyricslop?.role !== "audio" ||
						element.lyricslop.instanceId !== section.instanceId
					) {
						continue;
					}

					const leadingTrim = maxMediaTime({
						a: ZERO_MEDIA_TIME,
						b: subMediaTime({
							a: section.startTime,
							b: element.startTime,
						}),
					});
					const trailingTrim = maxMediaTime({
						a: ZERO_MEDIA_TIME,
						b: subMediaTime({
							a: addMediaTime({
								a: element.startTime,
								b: element.duration,
							}),
							b: section.endTime,
						}),
					});
					updates.push({
						trackId: track.id,
						elementId: element.id,
						patch: {
							startTime: ZERO_MEDIA_TIME,
							duration: sectionDuration,
							trimStart: addMediaTime({
								a: element.trimStart,
								b: leadingTrim,
							}),
							trimEnd: addMediaTime({
								a: element.trimEnd,
								b: trailingTrim,
							}),
						},
					});
				}
			}

			const commands: Command[] = [new UpdateElementsCommand({ updates })];
			if (deletedCues.length > 0) {
				commands.push(new DeleteElementsCommand({ elements: deletedCues }));
			}
			editor.command.execute({ command: new BatchCommand(commands) });
		},
		[editor.command, scene],
	);
	const handleMoveLyricSection = useCallback(
		({
			section,
			delta,
		}: {
			section: ReturnType<typeof getLyricslopSectionRanges>[number];
			delta: MediaTime;
		}) => {
			if (!scene || delta === 0) return;
			const isMember = (element: TimelineElement) =>
				element.lyricslop?.instanceId === section.instanceId &&
				(section.isDetached
					? element.lyricslop?.bundleId === section.sectionId
					: !element.lyricslop?.bundleId);
			const members: TimelineElement[] = [];
			for (const track of scene.tracks.overlay) members.push(...track.elements);
			members.push(...scene.tracks.main.elements);
			for (const track of scene.tracks.audio) members.push(...track.elements);
			const movingMembers = members.filter(isMember);
			if (movingMembers.length === 0) return;
			const minimumStart = movingMembers.reduce(
				(current, element) =>
					minMediaTime({ a: current, b: element.startTime }),
				movingMembers[0].startTime,
			);
			const appliedDelta = maxMediaTime({
				a: subMediaTime({ a: ZERO_MEDIA_TIME, b: minimumStart }),
				b: delta,
			});
			if (appliedDelta === 0) return;
			const before = scene.tracks;
			const after = cloneSceneTracks({ tracks: before });
			for (const track of after.overlay) {
				for (const element of track.elements) {
					if (!isMember(element)) continue;
					element.startTime = addMediaTime({
						a: element.startTime,
						b: appliedDelta,
					});
				}
			}
			for (const element of after.main.elements) {
				if (!isMember(element)) continue;
				element.startTime = addMediaTime({
					a: element.startTime,
					b: appliedDelta,
				});
			}
			for (const track of after.audio) {
				for (const element of track.elements) {
					if (!isMember(element)) continue;
					element.startTime = addMediaTime({
						a: element.startTime,
						b: appliedDelta,
					});
				}
			}
			editor.command.execute({
				command: new TracksSnapshotCommand({ before, after }),
			});
		},
		[editor.command, scene],
	);
	const handleDetachLyricSection = useCallback(
		(section: ReturnType<typeof getLyricslopSectionRanges>[number]) => {
			if (!scene || section.isDetached) return;
			const before = scene.tracks;
			const after = cloneSceneTracks({ tracks: before });
			let foundAudio = false;
			for (const track of after.overlay) {
				for (const element of track.elements) {
					if (
						element.lyricslop?.role !== "cue" ||
						element.lyricslop.instanceId !== section.instanceId ||
						element.lyricslop.sectionId !== section.sectionId
					)
						continue;
					element.lyricslop = {
						...element.lyricslop,
						bundleId: section.sectionId,
					};
				}
			}
			for (const track of after.audio) {
				track.elements = track.elements.flatMap((element) => {
					if (
						element.lyricslop?.role !== "audio" ||
						element.lyricslop.instanceId !== section.instanceId ||
						element.lyricslop.bundleId ||
						section.startTime < element.startTime ||
						section.endTime >
							addMediaTime({
								a: element.startTime,
								b: element.duration,
							})
					) {
						return [element];
					}
					const baseLyricslop = element.lyricslop;
					foundAudio = true;
					const end = addMediaTime({
						a: element.startTime,
						b: element.duration,
					});
					const beforeDuration = subMediaTime({
						a: section.startTime,
						b: element.startTime,
					});
					const detachedDuration = subMediaTime({
						a: section.endTime,
						b: section.startTime,
					});
					const afterDuration = subMediaTime({
						a: end,
						b: section.endTime,
					});
					const makeSlice = ({
						startTime,
						duration,
						trimStart,
						trimEnd,
						bundleId,
					}: {
						startTime: MediaTime;
						duration: MediaTime;
						trimStart: MediaTime;
						trimEnd: MediaTime;
						bundleId?: string;
					}): AudioElement => ({
						...element,
						id: generateUUID(),
						startTime,
						duration,
						trimStart,
						trimEnd,
						lyricslop: {
							...baseLyricslop,
							...(bundleId
								? {
										bundleId,
										sectionId: section.sectionId,
										sectionName: section.name,
										sectionColor: section.color,
									}
								: {}),
						},
					});
					return [
						...(beforeDuration > 0
							? [
									makeSlice({
										startTime: element.startTime,
										duration: beforeDuration,
										trimStart: element.trimStart,
										trimEnd: addMediaTime({
											a: element.trimEnd,
											b: subMediaTime({
												a: end,
												b: section.startTime,
											}),
										}),
									}),
								]
							: []),
						makeSlice({
							startTime: section.startTime,
							duration: detachedDuration,
							trimStart: addMediaTime({
								a: element.trimStart,
								b: beforeDuration,
							}),
							trimEnd: addMediaTime({
								a: element.trimEnd,
								b: afterDuration,
							}),
							bundleId: section.sectionId,
						}),
						...(afterDuration > 0
							? [
									makeSlice({
										startTime: section.endTime,
										duration: afterDuration,
										trimStart: addMediaTime({
											a: element.trimStart,
											b: addMediaTime({
												a: beforeDuration,
												b: detachedDuration,
											}),
										}),
										trimEnd: element.trimEnd,
									}),
								]
							: []),
					];
				});
			}
			if (!foundAudio) return;
			editor.command.execute({
				command: new TracksSnapshotCommand({ before, after }),
			});
		},
		[editor.command, scene],
	);
	const mainTrackId = scene?.tracks.main.id ?? null;
	const seek = (time: MediaTime) => editor.playback.seek({ time });

	const timelineRef = useRef<HTMLDivElement>(null);
	const timelineHeaderRef = useRef<HTMLDivElement>(null);
	const rulerRef = useRef<HTMLDivElement>(null);
	const rulerScrollRef = useRef<HTMLDivElement>(null);
	const tracksContainerRef = useRef<HTMLDivElement>(null);
	const tracksScrollRef = useRef<HTMLDivElement>(null);
	const trackLabelsRef = useRef<HTMLDivElement>(null);
	const playheadRef = useRef<HTMLDivElement>(null);
	const trackLabelsScrollRef = useRef<HTMLDivElement>(null);

	const [currentSnapPoint, setCurrentSnapPoint] = useState<SnapPoint | null>(
		null,
	);
	const { width: tracksContainerWidth } = useContainerSize({
		containerRef: tracksContainerRef,
	});
	const { height: timelineHeaderHeightValue } = useContainerSize({
		containerRef: timelineHeaderRef,
	});
	const { viewportWidth: tracksViewportWidth } = useScrollPosition({
		scrollRef: tracksScrollRef,
	});

	const handleSnapPointChange = useCallback((snapPoint: SnapPoint | null) => {
		setCurrentSnapPoint(snapPoint);
	}, []);

	const timelineDuration = timeline.getTotalDuration() || 0;
	const containerWidth = tracksContainerWidth || FALLBACK_CONTAINER_WIDTH;
	const minZoomLevel = getTimelineZoomMin({
		duration: timelineDuration,
		containerWidth,
	});

	const savedViewState = editor.project.getTimelineViewState();

	const { zoomLevel, setZoomLevel, handleWheel, saveScrollPosition } =
		useTimelineZoom({
			containerRef: timelineRef,
			minZoom: minZoomLevel,
			initialZoom: savedViewState?.zoomLevel,
			initialScrollLeft: savedViewState?.scrollLeft,
			initialPlayheadTime: savedViewState?.playheadTime,
			tracksScrollRef,
			rulerScrollRef,
		});
	const { isResizing, handleResizeStart } = useTimelineResize({
		zoomLevel,
		onSnapPointChange: handleSnapPointChange,
	});

	const expandedElementIds = useTimelineStore((s) => s.expandedElementIds);

	const getTrackExpansionHeight = useCallback(
		(trackIndex: number) => {
			const track = tracks[trackIndex];
			if (!track) return 0;
			return computeTrackExpansionHeight({ track, expandedElementIds });
		},
		[tracks, expandedElementIds],
	);

	// Stable refs so the wheel listener never goes stale
	const setZoomLevelRef = useRef(setZoomLevel);
	useEffect(() => {
		setZoomLevelRef.current = setZoomLevel;
	}, [setZoomLevel]);

	const saveScrollPositionRef = useRef(saveScrollPosition);
	useEffect(() => {
		saveScrollPositionRef.current = saveScrollPosition;
	}, [saveScrollPosition]);

	const minZoomLevelRef = useRef(minZoomLevel);
	useEffect(() => {
		minZoomLevelRef.current = minZoomLevel;
	}, [minZoomLevel]);

	// Pushes tracks scroll position to the two overflow:hidden followers
	// (ruler and track labels). Called from the wheel handler (before paint,
	// zero lag) and from onScroll on the tracks area (covers scrollbar drag).
	const syncFollowers = useCallback(() => {
		const tracks = tracksScrollRef.current;
		if (!tracks) return;
		if (rulerScrollRef.current) {
			rulerScrollRef.current.scrollLeft = tracks.scrollLeft;
		}
		if (trackLabelsScrollRef.current) {
			trackLabelsScrollRef.current.scrollTop = tracks.scrollTop;
		}
	}, []);

	// Single non-passive capture listener owns all wheel input. Prevents any
	// native scroll or browser zoom from firing inside the timeline.
	useEffect(() => {
		const container = timelineRef.current;
		if (!container) return;

		let pendingZoomDelta = 0;
		let zoomRafId: ReturnType<typeof requestAnimationFrame> | null = null;

		const onWheel = (e: WheelEvent) => {
			const isZoom = e.ctrlKey || e.metaKey;

			if (isZoom) {
				e.preventDefault();
				const normalizedDelta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
				pendingZoomDelta += normalizedDelta;

				if (zoomRafId === null) {
					zoomRafId = requestAnimationFrame(() => {
						const frameRawDelta = pendingZoomDelta;
						const cappedDelta =
							Math.sign(frameRawDelta) * Math.min(Math.abs(frameRawDelta), 30);
						const zoomFactor = Math.exp(-cappedDelta / 300);
						setZoomLevelRef.current((prev) => prev * zoomFactor);
						pendingZoomDelta = 0;
						zoomRafId = null;
					});
				}
				return;
			}

			const tracks = tracksScrollRef.current;
			if (!tracks) return;

			const isHorizontal =
				e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY);

			e.preventDefault();

			if (isHorizontal) {
				const raw =
					Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
				const clamped =
					Math.sign(raw) *
					Math.min(Math.abs(raw), TIMELINE_HORIZONTAL_WHEEL_STEP_PX);
				tracks.scrollLeft = Math.max(0, tracks.scrollLeft + clamped);
			} else {
				tracks.scrollTop = Math.max(0, tracks.scrollTop + e.deltaY);
			}

			syncFollowers();
			saveScrollPositionRef.current();
		};

		container.addEventListener("wheel", onWheel, {
			passive: false,
			capture: true,
		});
		return () => {
			container.removeEventListener("wheel", onWheel, { capture: true });
			if (zoomRafId !== null) cancelAnimationFrame(zoomRafId);
		};
	}, [syncFollowers]);

	useInitialScrollBottom({
		tracksScrollRef,
		trackLabelsScrollRef,
		onAfterScroll: () => saveScrollPositionRef.current(),
		isReady: tracks.length > 0,
	});

	const { dragView, handleElementMouseDown, handleElementClick } =
		useElementInteraction({
			zoomLevel,
			tracksContainerRef,
			tracksScrollRef,
			snappingEnabled,
			onSnapPointChange: handleSnapPointChange,
		});
	const isElementDragging = dragView.kind === "dragging";

	const {
		dragState: bookmarkDragState,
		handleBookmarkMouseDown,
		lastMouseXRef: bookmarkLastMouseXRef,
	} = useBookmarkDrag({
		zoomLevel,
		scrollRef: tracksScrollRef,
		snappingEnabled,
		onSnapPointChange: handleSnapPointChange,
	});

	const { handleRulerMouseDown: handlePlayheadRulerMouseDown } =
		useTimelinePlayhead({
			zoomLevel,
			rulerScrollRef,
			tracksScrollRef,
			playheadRef,
		});

	const { isDragOver, dropTarget, dragProps } = useTimelineDragDrop({
		containerRef: tracksContainerRef,
		tracksScrollRef,
		zoomLevel,
	});

	const {
		selectionBox,
		handleMouseDown: handleSelectionMouseDown,
		isSelecting,
		shouldIgnoreClick,
	} = useBoxSelect({
		containerRef: tracksContainerRef,
		selectedIds: selectedElements,
		anchorId: null,
		getIsAdditiveSelection: (event) =>
			event.shiftKey || event.ctrlKey || event.metaKey,
		resolveIntersections: ({ startPos, currentPos }) => {
			if (!tracksContainerRef.current) {
				return [];
			}

			return resolveTimelineElementIntersections({
				container: tracksContainerRef.current,
				scrollContainer: tracksScrollRef.current,
				tracks,
				zoomLevel,
				startPos,
				currentPos,
			});
		},
		onSelectionChange: ({ intersectedIds, isAdditive }) => {
			if (isAdditive) {
				mergeElementsIntoSelection({ elements: intersectedIds });
			} else {
				setElementSelection({ elements: intersectedIds });
			}
		},
	});

	const contentWidth = timelineTimeToPixels({
		time: timelineDuration,
		zoomLevel,
	});
	const paddingPx = getTimelinePaddingPx({
		containerWidth,
		zoomLevel,
		minZoom: minZoomLevel,
	});
	const dynamicTimelineWidth = Math.max(
		contentWidth + paddingPx,
		containerWidth,
	);
	const hasHorizontalScrollbar =
		dynamicTimelineWidth > (tracksViewportWidth || containerWidth);

	useEdgeAutoScroll({
		isActive: bookmarkDragState.isDragging,
		getMouseClientX: () => bookmarkLastMouseXRef.current,
		rulerScrollRef,
		tracksScrollRef,
		contentWidth: dynamicTimelineWidth,
	});

	useEdgeAutoScroll({
		isActive: isElementDragging,
		getMouseClientX: () =>
			dragView.kind === "dragging" ? dragView.currentMouseX : 0,
		rulerScrollRef,
		tracksScrollRef,
		contentWidth: dynamicTimelineWidth,
	});

	const showSnapIndicator =
		snappingEnabled &&
		currentSnapPoint !== null &&
		(isElementDragging || bookmarkDragState.isDragging || isResizing);

	const { handleTracksMouseDown, handleTracksClick } = useTimelineSeek({
		playheadRef,
		trackLabelsRef,
		rulerScrollRef,
		tracksScrollRef,
		zoomLevel,
		duration: timeline.getTotalDuration(),
		isSelecting,
		clearSelectedElements: clearElementSelection,
		seek,
	});

	const timelineHeaderHeight =
		timelineHeaderHeightValue + TIMELINE_CONTENT_TOP_PADDING_PX;

	return (
		<section
			className={
				"panel bg-background relative flex h-full flex-col overflow-hidden rounded-sm border"
			}
			{...dragProps}
			aria-label="Timeline"
		>
			<TimelineToolbar
				zoomLevel={zoomLevel}
				minZoom={minZoomLevel}
				setZoomLevel={({ zoom }) => setZoomLevel(zoom)}
			/>

			<div className="relative flex flex-1 overflow-hidden" ref={timelineRef}>
				<TrackLabelsPanel
					trackLabelsRef={trackLabelsRef}
					trackLabelsScrollRef={trackLabelsScrollRef}
					timelineHeaderHeight={timelineHeaderHeight}
					hasHorizontalScrollbar={hasHorizontalScrollbar}
					getTrackExpansionHeight={getTrackExpansionHeight}
					sectionRailHeight={lyricSectionRailHeight}
				/>

				<div
					className="relative isolate flex flex-1 flex-col overflow-hidden"
					ref={tracksContainerRef}
				>
					<SelectionBox bounds={selectionBox?.bounds ?? null} />
					<DragLine
						dropTarget={dropTarget}
						tracks={tracks}
						isVisible={isDragOver && !dropTarget?.targetElement}
						headerHeight={timelineHeaderHeight}
					/>
					<DragLine
						dropTarget={isElementDragging ? dragView.dropTarget : null}
						tracks={tracks}
						isVisible={isElementDragging}
						headerHeight={timelineHeaderHeight}
					/>

					<div ref={rulerScrollRef} className="shrink-0 overflow-hidden">
						<div
							ref={timelineHeaderRef}
							className="flex flex-col"
							style={{ width: `${dynamicTimelineWidth}px` }}
						>
							<TimelineRuler
								zoomLevel={zoomLevel}
								dynamicTimelineWidth={dynamicTimelineWidth}
								rulerRef={rulerRef}
								tracksScrollRef={rulerScrollRef}
								handleWheel={handleWheel}
								handleRulerMouseDown={handlePlayheadRulerMouseDown}
							/>
							<TimelineBookmarksRow
								zoomLevel={zoomLevel}
								dynamicTimelineWidth={dynamicTimelineWidth}
								dragState={bookmarkDragState}
								onBookmarkMouseDown={handleBookmarkMouseDown}
								handleWheel={handleWheel}
								handleRulerMouseDown={handlePlayheadRulerMouseDown}
							/>
						</div>
					</div>

					<ScrollArea
						className="flex-1"
						ref={tracksScrollRef}
						onScroll={() => {
							syncFollowers();
							saveScrollPosition();
						}}
					>
						<div
							className="flex min-h-full flex-col"
							style={{ width: `${dynamicTimelineWidth}px` }}
						>
							{lyricSectionRanges.length > 0 && (
								<LyricSectionRail
									sections={lyricSectionRanges}
									zoomLevel={zoomLevel}
									onCutSection={handleCutLyricSection}
									onDetachSection={handleDetachLyricSection}
									onMoveSection={handleMoveLyricSection}
								/>
							)}
							{/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- spatial gesture surface (tracks container background); direct-target clicks here originate box-select or clear selection. Keyboard control is global timeline shortcuts. */}
							<div
								className="relative shrink-0"
								style={{
									height: `${
										Math.max(
											TRACKS_CONTAINER_HEIGHT.min,
											Math.min(
												TRACKS_CONTAINER_HEIGHT.max,
												getTotalTracksHeight({
													tracks,
													getExtraHeight: getTrackExpansionHeight,
												}),
											),
										) + TIMELINE_CONTENT_TOP_PADDING_PX
									}px`,
								}}
								onMouseDown={(event) => {
									const isDirectTarget = event.target === event.currentTarget;
									if (!isDirectTarget) return;
									event.stopPropagation();
									handleTracksMouseDown(event);
									handleSelectionMouseDown(event);
								}}
								onClick={(event) => {
									const isDirectTarget = event.target === event.currentTarget;
									if (!isDirectTarget) return;
									event.stopPropagation();
									handleTracksClick(event);
								}}
							>
								{tracks.length > 0 && (
									<TimelineTrackRows
										mainTrackId={mainTrackId}
										zoomLevel={zoomLevel}
										dragView={dragView}
										onResizeStart={handleResizeStart}
										onElementMouseDown={handleElementMouseDown}
										onElementClick={handleElementClick}
										onTrackMouseDown={(event) => {
											handleSelectionMouseDown(event);
											handleTracksMouseDown(event);
										}}
										onTrackMouseUp={handleTracksClick}
										shouldIgnoreClick={shouldIgnoreClick}
										isDragOver={isDragOver}
										dropTarget={dropTarget}
									/>
								)}
							</div>
							<TimelineGutter
								onMouseDown={(event) => {
									handleTracksMouseDown(event);
									handleSelectionMouseDown(event);
								}}
								onClick={handleTracksClick}
							/>
						</div>
					</ScrollArea>

					<TimelinePlayhead
						zoomLevel={zoomLevel}
						hasHorizontalScrollbar={hasHorizontalScrollbar}
						rulerScrollRef={rulerScrollRef}
						tracksScrollRef={tracksScrollRef}
						timelineRef={timelineRef}
						playheadRef={playheadRef}
						isSnappingToPlayhead={
							showSnapIndicator && currentSnapPoint?.type === "playhead"
						}
					/>
				</div>
				<SnapIndicator
					snapPoint={currentSnapPoint}
					zoomLevel={zoomLevel}
					timelineRef={timelineRef}
					tracksScrollRef={tracksScrollRef}
					isVisible={showSnapIndicator}
				/>
			</div>
		</section>
	);
}

function TrackLabelsPanel({
	trackLabelsRef,
	trackLabelsScrollRef,
	timelineHeaderHeight,
	hasHorizontalScrollbar,
	getTrackExpansionHeight,
	sectionRailHeight,
}: {
	trackLabelsRef: React.RefObject<HTMLDivElement | null>;
	trackLabelsScrollRef: React.RefObject<HTMLDivElement | null>;
	timelineHeaderHeight: number;
	hasHorizontalScrollbar: boolean;
	getTrackExpansionHeight: (trackIndex: number) => number;
	sectionRailHeight: number;
}) {
	const editor = useEditor();
	const scene = useEditor((e) => e.scenes.getActiveSceneOrNull());
	const tracks = useMemo<TimelineTrack[]>(
		() => getVisibleTimelineTracks({ scene }),
		[scene],
	);
	const { selectedElements } = useElementSelection();
	const tracksWithSelection = useMemo(
		() => new Set(selectedElements.map((el) => el.trackId)),
		[selectedElements],
	);

	const expandedElementIds = useTimelineStore((s) => s.expandedElementIds);
	const openLyricslopStyle = usePropertiesStore((s) => s.openLyricslopStyle);
	const trackExpandedRowsMap = useMemo(
		() =>
			tracks.map((track) =>
				getTrackExpandedRows({ track, expandedElementIds }),
			),
		[tracks, expandedElementIds],
	);

	return (
		<div
			className="flex shrink-0 flex-col border-r"
			style={{ width: `${TIMELINE_TRACK_LABELS_COLUMN_WIDTH_PX}px` }}
		>
			<div
				className="shrink-0"
				style={{ height: timelineHeaderHeight || 48 }}
			/>
			<div ref={trackLabelsRef} className="flex-1 overflow-hidden">
				<div ref={trackLabelsScrollRef} className="size-full overflow-hidden">
					{sectionRailHeight > 0 && (
						<div
							className="bg-muted/20 shrink-0 border-b"
							style={{ height: `${sectionRailHeight}px` }}
						/>
					)}
					{tracks.length > 0 && (
						<div
							className="flex flex-col"
							style={{ gap: `${TIMELINE_TRACK_GAP_PX}px` }}
						>
							{tracks.map((track, index) => {
								const expandedRows = trackExpandedRowsMap[index];
								const baseHeight = getTrackHeight({ type: track.type, track });
								const lyricSongTrackLabel = getLyricslopTrackLabel({ track });
								const lyricStyleInstanceId = isLyricslopCueTrack({ track })
									? (track.elements[0]?.lyricslop?.instanceId ?? null)
									: null;

								return (
									<div
										key={track.id}
										className={cn(
											"group flex flex-col",
											tracksWithSelection.has(track.id) &&
												SELECTED_TRACK_ROW_CLASS,
										)}
										style={{
											height: `${baseHeight + getTrackExpansionHeight(index)}px`,
										}}
									>
										<div
											className={cn(
												"flex shrink-0 items-center justify-end gap-2 px-3",
												lyricSongTrackLabel &&
													"border-primary/70 border-l-2 bg-primary/5",
											)}
											style={{ height: `${baseHeight}px` }}
										>
											{lyricSongTrackLabel && (
												<span className="text-primary mr-auto truncate text-[9px] font-medium tracking-wide uppercase">
													{lyricSongTrackLabel}
												</span>
											)}
											{lyricStyleInstanceId && (
												<Button
													aria-label="Open lyric style settings"
													className="text-primary hover:text-primary size-6"
													size="icon"
													variant="ghost"
													onClick={(event) => {
														event.stopPropagation();
														openLyricslopStyle({
															instanceId: lyricStyleInstanceId,
														});
													}}
												>
													<HugeiconsIcon
														icon={Settings01Icon}
														className="size-3.5"
													/>
												</Button>
											)}
											{canTrackHaveAudio(track) && (
												<TrackToggleIcon
													isOff={track.muted}
													icons={{
														on: VolumeHighIcon,
														off: VolumeOffIcon,
													}}
													onClick={() =>
														editor.timeline.toggleTrackMute({
															trackId: track.id,
														})
													}
												/>
											)}
											{canTrackBeHidden(track) && (
												<TrackToggleIcon
													isOff={track.hidden}
													icons={{
														on: ViewIcon,
														off: ViewOffSlashIcon,
													}}
													onClick={() =>
														editor.timeline.toggleTrackVisibility({
															trackId: track.id,
														})
													}
												/>
											)}
											<TrackIcon track={track} />
										</div>
										{expandedRows.length > 0 && (
											<PropertyTree rows={expandedRows} />
										)}
									</div>
								);
							})}
						</div>
					)}
				</div>
			</div>
			<div
				className="bg-background shrink-0"
				style={{
					height: hasHorizontalScrollbar ? TIMELINE_SCROLLBAR_SIZE_PX : 0,
				}}
			/>
		</div>
	);
}

function formatSectionTimestamp({ time }: { time: MediaTime }): string {
	const totalSeconds = Math.max(0, Math.floor(time / TICKS_PER_SECOND));
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function formatSectionDuration({
	startTime,
	endTime,
}: {
	startTime: MediaTime;
	endTime: MediaTime;
}): string {
	const seconds = Math.max(
		1,
		Math.round((endTime - startTime) / TICKS_PER_SECOND),
	);
	return `${seconds}s`;
}

function LyricSectionRail({
	sections,
	zoomLevel,
	onCutSection,
	onDetachSection,
	onMoveSection,
}: {
	sections: ReturnType<typeof getLyricslopSectionRanges>;
	zoomLevel: number;
	onCutSection: (
		section: ReturnType<typeof getLyricslopSectionRanges>[number],
	) => void;
	onDetachSection: (
		section: ReturnType<typeof getLyricslopSectionRanges>[number],
	) => void;
	onMoveSection: (args: {
		section: ReturnType<typeof getLyricslopSectionRanges>[number];
		delta: MediaTime;
	}) => void;
}) {
	return (
		<div
			className="bg-muted/20 relative shrink-0 border-b"
			style={{ height: `${LYRIC_SECTION_RAIL_HEIGHT_PX}px` }}
			aria-label="Song sections"
		>
			{sections.map((section) => {
				const left = timelineTimeToPixels({
					time: section.startTime,
					zoomLevel,
				});
				const width = Math.max(
					2,
					timelineTimeToPixels({
						time: subMediaTime({
							a: section.endTime,
							b: section.startTime,
						}),
						zoomLevel,
					}),
				);
				const label = `${section.name} (${formatSectionTimestamp({ time: section.startTime })} – ${formatSectionTimestamp({ time: section.endTime })} · ${formatSectionDuration({ startTime: section.startTime, endTime: section.endTime })})`;

				return (
					<div
						key={section.id}
						className="absolute top-1 bottom-1 flex min-w-0 cursor-grab items-center gap-2 overflow-hidden rounded-sm border px-3 text-[10px] font-semibold tracking-wide whitespace-nowrap active:cursor-grabbing"
						style={{
							left: `${left}px`,
							width: `${width}px`,
							borderColor: section.color,
							backgroundColor: `color-mix(in srgb, ${section.color} 22%, transparent)`,
							color: section.color,
						}}
						title={label}
						onPointerDown={(event) => {
							if (
								event.button !== 0 ||
								(event.target instanceof Element &&
									event.target.closest("button"))
							)
								return;
							event.currentTarget.setPointerCapture(event.pointerId);
							const originX = event.clientX;
							const element = event.currentTarget;
							const onPointerUp = (upEvent: PointerEvent) => {
								const delta = mediaTime({
									ticks: Math.round(
										((upEvent.clientX - originX) /
											(BASE_TIMELINE_PIXELS_PER_SECOND * zoomLevel)) *
											TICKS_PER_SECOND,
									),
								});
								if (delta !== ZERO_MEDIA_TIME)
									onMoveSection({ section, delta });
								element.removeEventListener("pointerup", onPointerUp);
							};
							element.addEventListener("pointerup", onPointerUp, {
								once: true,
							});
						}}
					>
						<span className="min-w-0 truncate">{label}</span>
						<Button
							size="sm"
							variant="outline"
							className="ml-1 h-5 shrink-0 border-current bg-background/65 px-2 text-[9px] font-semibold hover:bg-background"
							onMouseDown={(event) => event.stopPropagation()}
							onClick={(event) => {
								event.stopPropagation();
								onCutSection(section);
							}}
						>
							Cut {section.name}
						</Button>
						{!section.isDetached && (
							<Button
								size="sm"
								variant="ghost"
								className="h-5 shrink-0 px-2 text-[9px] font-semibold"
								onMouseDown={(event) => event.stopPropagation()}
								onClick={(event) => {
									event.stopPropagation();
									onDetachSection(section);
								}}
							>
								Detach
							</Button>
						)}
					</div>
				);
			})}
		</div>
	);
}

function TimelineTrackRows({
	mainTrackId,
	zoomLevel,
	dragView,
	onResizeStart,
	onElementMouseDown,
	onElementClick,
	onTrackMouseDown,
	onTrackMouseUp,
	shouldIgnoreClick,
	isDragOver,
	dropTarget,
}: {
	mainTrackId: string | null;
	zoomLevel: number;
	dragView: ElementDragView;
	onResizeStart: React.ComponentProps<
		typeof TimelineTrackContent
	>["onResizeStart"];
	onElementMouseDown: React.ComponentProps<
		typeof TimelineTrackContent
	>["onElementMouseDown"];
	onElementClick: React.ComponentProps<
		typeof TimelineTrackContent
	>["onElementClick"];
	onTrackMouseDown: (event: React.MouseEvent) => void;
	onTrackMouseUp: (event: React.MouseEvent) => void;
	shouldIgnoreClick: () => boolean;
	isDragOver: boolean;
	dropTarget: DropTarget | null;
}) {
	const timeline = useEditor((e) => e.timeline);
	const scene = useEditor((e) => e.scenes.getActiveSceneOrNull());
	const tracks = useMemo<TimelineTrack[]>(
		() => getVisibleTimelineTracks({ scene }),
		[scene],
	);
	const { selectedElements } = useElementSelection();
	const tracksWithSelection = useMemo(
		() => new Set(selectedElements.map((el) => el.trackId)),
		[selectedElements],
	);

	const expandedElementIds = useTimelineStore((s) => s.expandedElementIds);

	const getTrackExpansionHeight = useCallback(
		(trackIndex: number) => {
			const track = tracks[trackIndex];
			if (!track) return 0;
			return computeTrackExpansionHeight({ track, expandedElementIds });
		},
		[tracks, expandedElementIds],
	);

	const draggingElementIds = useMemo(
		() =>
			dragView.kind === "dragging"
				? dragView.memberTimeOffsets
				: (null as ReadonlyMap<string, MediaTime> | null),
		[dragView],
	);
	const sortedTracks = useMemo(() => {
		if (!draggingElementIds)
			return tracks.map((track, index) => ({ track, index }));
		return [...tracks]
			.map((track, index) => ({ track, index }))
			.sort((a, b) => {
				const aHasDragged = a.track.elements.some((element) =>
					draggingElementIds.has(element.id),
				);
				const bHasDragged = b.track.elements.some((element) =>
					draggingElementIds.has(element.id),
				);
				if (aHasDragged) return 1;
				if (bHasDragged) return -1;
				return 0;
			});
	}, [tracks, draggingElementIds]);

	return (
		<>
			{sortedTracks.map(({ track, index }) => (
				<ContextMenu key={track.id}>
					<ContextMenuTrigger asChild>
						<div
							className={cn(
								"absolute right-0 left-0 transition-colors",
								(isLyricslopCueTrack({ track }) ||
									isLyricslopAudioTrack({ track })) &&
									"border-primary/45 border-l-2 bg-primary/[0.035]",
								tracksWithSelection.has(track.id) && SELECTED_TRACK_ROW_CLASS,
							)}
							style={{
								top: `${TIMELINE_CONTENT_TOP_PADDING_PX + getCumulativeHeightBefore({ tracks, trackIndex: index, getExtraHeight: getTrackExpansionHeight })}px`,
								height: `${getTrackHeight({ type: track.type, track }) + getTrackExpansionHeight(index)}px`,
							}}
						>
							<TimelineTrackContent
								track={track}
								zoomLevel={zoomLevel}
								dragView={dragView}
								onResizeStart={onResizeStart}
								onElementMouseDown={onElementMouseDown}
								onElementClick={onElementClick}
								onTrackMouseDown={onTrackMouseDown}
								onTrackMouseUp={onTrackMouseUp}
								shouldIgnoreClick={shouldIgnoreClick}
								targetElementId={
									isDragOver
										? (dropTarget?.targetElement?.elementId ?? null)
										: null
								}
							/>
						</div>
					</ContextMenuTrigger>
					<ContextMenuContent className="w-40">
						<ContextMenuItem
							icon={<HugeiconsIcon icon={TaskAdd02Icon} />}
							onClick={(event: React.MouseEvent) => {
								event.stopPropagation();
								invokeAction("paste-copied");
							}}
						>
							Paste elements
						</ContextMenuItem>
						<ContextMenuItem
							icon={<HugeiconsIcon icon={VolumeHighIcon} />}
							onClick={(event: React.MouseEvent) => {
								event.stopPropagation();
								timeline.toggleTrackMute({ trackId: track.id });
							}}
						>
							{canTrackHaveAudio(track) && track.muted
								? "Unmute track"
								: "Mute track"}
						</ContextMenuItem>
						<ContextMenuItem
							icon={<HugeiconsIcon icon={ViewIcon} />}
							onClick={(event: React.MouseEvent) => {
								event.stopPropagation();
								timeline.toggleTrackVisibility({ trackId: track.id });
							}}
						>
							{canTrackBeHidden(track) && track.hidden
								? "Show track"
								: "Hide track"}
						</ContextMenuItem>
						{track.id !== mainTrackId && (
							<ContextMenuItem
								icon={<HugeiconsIcon icon={Delete02Icon} />}
								onClick={(event: React.MouseEvent) => {
									event.stopPropagation();
									timeline.removeTrack({ trackId: track.id });
								}}
								variant="destructive"
							>
								Delete track
							</ContextMenuItem>
						)}
					</ContextMenuContent>
				</ContextMenu>
			))}
		</>
	);
}

function TimelineGutter({
	onMouseDown,
	onClick,
}: {
	onMouseDown: (event: React.MouseEvent) => void;
	onClick: (event: React.MouseEvent) => void;
}) {
	return (
		// eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- spatial gesture surface (empty space below tracks); clicks here clear selection. Keyboard control is global timeline shortcuts.
		<div className="flex-1" onMouseDown={onMouseDown} onClick={onClick} />
	);
}

function TrackIcon({ track }: { track: TimelineTrack }) {
	return <>{TRACK_ICONS[track.type]}</>;
}

function TrackToggleIcon({
	isOff,
	icons,
	onClick,
}: {
	isOff: boolean;
	icons: {
		on: IconSvgElement;
		off: IconSvgElement;
	};
	onClick: () => void;
}) {
	return (
		<>
			{isOff ? (
				<HugeiconsIcon
					icon={icons.off}
					className="text-destructive size-4 cursor-pointer"
					onClick={onClick}
				/>
			) : (
				<HugeiconsIcon
					icon={icons.on}
					className="text-muted-foreground size-4 cursor-pointer"
					onClick={onClick}
				/>
			)}
		</>
	);
}

function PropertyTree({ rows }: { rows: ExpandedRow[] }) {
	return (
		<div className="flex flex-col overflow-hidden">
			{rows.map((row) => (
				<div
					key={row.propertyPath}
					className={cn("flex shrink-0 items-center px-3 bg-muted/50")}
					style={{ height: `${KEYFRAME_LANE_HEIGHT_PX}px` }}
				>
					<span className="text-muted-foreground truncate text-xs leading-none">
						{getPropertyLabel(row.propertyPath)}
					</span>
				</div>
			))}
		</div>
	);
}
