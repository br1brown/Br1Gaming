export interface StorySummary {
    slug: string;
    title: string;
    description: string;
    /** Finali della storia, nell'ordine in cui sono scritti (id = sceneId della scena finale). */
    endings: StoryEnding[];
}

export interface StoryEnding {
    id: string;
    title: string;
}

export interface ChoiceItem {
    id: string;
    text: string;
}

export interface StorySnapshotDto {
    storySlug: string;
    storyTitle: string;
    sceneId: string;
    sceneText: string;
    choices: ChoiceItem[];
    isEnding: boolean;
    consequences?: string;
    chosenChoiceText?: string;
    endingTitle?: string;
    endingImageId?: string;
    stats: Record<string, number>;
}

export type StoryTimelineItem =
    | { type: 'scene'; sceneId: string; text: string }
    | { type: 'choice'; text: string }
    | { type: 'consequence'; text: string }
    | { type: 'ending'; sceneId: string; text: string; title?: string; imageId?: string };
