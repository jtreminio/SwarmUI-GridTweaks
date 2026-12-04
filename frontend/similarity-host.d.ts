import type {
    GridViewerAxis,
    GridViewerValue,
    RunningGridSimilarityMath,
    RunningGridSimilarityPage,
    SimilarityData,
} from "./similarity-page";

declare global {
    const rawData: { axes: GridViewerAxis[] };
    const bootstrap: {
        Modal: {
            getInstance(element: HTMLElement): { hide(): void } | null;
            getOrCreateInstance(element: HTMLElement): { show(): void };
        };
    };
    let popoverLastImg: HTMLImageElement | null;
    function setShowVal(axis: string, value: string, show: boolean): void;
    function toggleShowVal(axis: string, value: string): void;
    function canShowVal(axis: string, value: string): boolean;
    function fillTable(): void;
    function getAxisById(id: string): GridViewerAxis | undefined;
    function getShownItemsOfAxis(axis: GridViewerAxis): GridViewerValue[];
    function getCurrentSelectedAxis(prefix: "x" | "y" | "x2" | "y2"): string;

    interface Window {
        RunningGridSimilarityMath: typeof RunningGridSimilarityMath;
        RunningGridSimilarityPage: typeof RunningGridSimilarityPage;
        runningGridSimilarityData?: SimilarityData;
        runningGridSimilarityPage?: RunningGridSimilarityPage;
    }
}
