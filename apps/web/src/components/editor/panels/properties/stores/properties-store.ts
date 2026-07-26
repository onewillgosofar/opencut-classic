import { create } from "zustand";

interface PropertiesState {
	activeTabPerType: Record<string, string>;
	setActiveTab: (args: { elementType: string; tabId: string }) => void;
	activeLyricslopStyleInstanceId: string | null;
	openLyricslopStyle: (args: { instanceId: string }) => void;
	closeLyricslopStyle: () => void;
	isTransformScaleLocked: boolean;
	setTransformScaleLocked: (args: { locked: boolean }) => void;
}

export const usePropertiesStore = create<PropertiesState>()((set) => ({
	activeTabPerType: {},
	setActiveTab: ({ elementType, tabId }) =>
		set((state) => ({
			activeTabPerType: { ...state.activeTabPerType, [elementType]: tabId },
		})),
	activeLyricslopStyleInstanceId: null,
	openLyricslopStyle: ({ instanceId }) =>
		set({ activeLyricslopStyleInstanceId: instanceId }),
	closeLyricslopStyle: () => set({ activeLyricslopStyleInstanceId: null }),
	isTransformScaleLocked: false,
	setTransformScaleLocked: ({ locked }) =>
		set({ isTransformScaleLocked: locked }),
}));
