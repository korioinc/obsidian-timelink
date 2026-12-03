import {
	findFirstInlineLinkSpan,
	parseWikiLinkParts,
	unescapeWikiSegment,
} from '../../shared/utils/wiki-link';
import type { TFileLike } from '../../shared/vault/register-vault-refresh';
import type { KanbanBoard, KanbanCard } from '../types';
import { splitCardTitle } from './card-link-resolver';

export function normalizeEventTargetPath(eventPath: string): string {
	return eventPath.endsWith('.md') ? eventPath : `${eventPath}.md`;
}

function getLinkDisplayText(linktext: string, linkedFile: Pick<TFileLike, 'basename'>): string {
	const parts = parseWikiLinkParts(linktext);
	if (parts?.alias) return parts.alias;
	return linkedFile.basename;
}

export function unlinkFirstInlineLinkTitle(
	title: string,
	linkedFile: Pick<TFileLike, 'basename'>,
): string {
	const { titleLine, rest } = splitCardTitle(title);
	const linkSpan = findFirstInlineLinkSpan(titleLine);
	const nextTitleLine = (() => {
		if (linkSpan?.kind === 'wiki') {
			return (
				titleLine.slice(0, linkSpan.index) +
				getLinkDisplayText(linkSpan.linktext, linkedFile) +
				titleLine.slice(linkSpan.endIndex)
			);
		}
		if (linkSpan?.kind === 'markdown') {
			const label = unescapeWikiSegment(linkSpan.label) || linkedFile.basename;
			return titleLine.slice(0, linkSpan.index) + label + titleLine.slice(linkSpan.endIndex);
		}
		return titleLine;
	})();
	return rest ? `${nextTitleLine}\n${rest}` : nextTitleLine;
}

export function unlinkBoardCardLinks<TFile extends Pick<TFileLike, 'path' | 'basename'>>(
	board: KanbanBoard,
	linkedCardFilesById: ReadonlyMap<string, TFile>,
	targetCardPaths: ReadonlySet<string>,
): { board: KanbanBoard; changedCards: number } {
	let changedCards = 0;
	const lanes = board.lanes.map((lane) => {
		let laneChanged = false;
		const cards = lane.cards.map((card: KanbanCard) => {
			const linkedCardFile = linkedCardFilesById.get(card.id);
			if (!linkedCardFile || !targetCardPaths.has(linkedCardFile.path)) return card;
			const nextTitle = unlinkFirstInlineLinkTitle(card.title, linkedCardFile);
			if (nextTitle === card.title) return card;
			laneChanged = true;
			changedCards += 1;
			return { ...card, title: nextTitle };
		});
		return laneChanged ? { ...lane, cards } : lane;
	});
	return changedCards > 0 ? { board: { ...board, lanes }, changedCards } : { board, changedCards };
}
