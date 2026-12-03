import { normalizeMarkdownNewlines } from '../../shared/frontmatter/markdown-frontmatter';
import { getLeafFilePath } from '../../shared/view/workspace-navigation';
import { type App, Component, MarkdownRenderer, Notice, TFile } from 'obsidian';
import { h } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

export const CARD_TITLE_LINK_CLICK_SUPPRESSION_MS = 250;

const getInteractionTimestamp = (): number =>
	(typeof window === 'undefined' ? undefined : window.performance?.now()) ?? Date.now();

export function createCardTitleLinkClickGuard(getNow: () => number = getInteractionTimestamp) {
	let suppressedUntil = 0;
	return {
		noteDragInteraction() {
			suppressedUntil = getNow() + CARD_TITLE_LINK_CLICK_SUPPRESSION_MS;
		},
		shouldSuppressClick() {
			return getNow() < suppressedUntil;
		},
	};
}

export type CardTitleMarkdownContext = {
	app: App;
	sourcePath: string;
};

type CardTitleRendererProps = {
	title: string;
	markdownContext: CardTitleMarkdownContext;
};

async function openCardTitleLink(app: App, href: string, sourcePath: string): Promise<void> {
	const hashIndex = href.indexOf('#');
	const hasSubpath = hashIndex >= 0;
	const linkPath = hasSubpath ? href.slice(0, hashIndex) : href;
	const destination = app.metadataCache.getFirstLinkpathDest(linkPath, sourcePath);
	if (destination instanceof TFile) {
		const existingLeaf = app.workspace
			.getLeavesOfType('markdown')
			.find((leaf) => getLeafFilePath(leaf) === destination.path);
		if (existingLeaf) {
			await Promise.resolve(app.workspace.revealLeaf(existingLeaf));
			app.workspace.setActiveLeaf?.(existingLeaf, { focus: true });
			if (hasSubpath) {
				await app.workspace.openLinkText(href, sourcePath, false);
			}
			return;
		}
	}

	await app.workspace.openLinkText(href, sourcePath, true);
}

export function CardTitleRenderer({
	title,
	markdownContext,
}: CardTitleRendererProps): h.JSX.Element {
	const hostRef = useRef<HTMLSpanElement>(null);
	const linkClickGuardRef = useRef(createCardTitleLinkClickGuard());

	useEffect(() => {
		const host = hostRef.current;
		if (!host) return;
		const dragContainer = host.closest<HTMLElement>('li[data-card-id]');
		const renderComponent = new Component();
		renderComponent.load();
		const renderContainer = host.ownerDocument.createElement('span');

		let cancelled = false;
		const displayTitle = normalizeMarkdownNewlines(title).replace(/\n/g, '<br>');

		void MarkdownRenderer.render(
			markdownContext.app,
			displayTitle,
			renderContainer,
			markdownContext.sourcePath,
			renderComponent,
		)
			.then(() => {
				if (cancelled) {
					renderComponent.unload();
					return;
				}
				renderContainer.querySelectorAll<HTMLAnchorElement>('a').forEach((anchor) => {
					anchor.setAttribute('draggable', 'false');
				});
				host.replaceChildren(...Array.from(renderContainer.childNodes));
			})
			.catch((error: unknown) => {
				if (cancelled) return;
				console.error('Failed to render kanban card title', error);
				host.textContent = title;
			});

		const handleDragInteraction = () => {
			linkClickGuardRef.current.noteDragInteraction();
		};
		const handleClick = (event: MouseEvent) => {
			const target = event.target as HTMLElement | null;
			if (!target) return;
			const anchor = target.closest('a.internal-link');
			if (!anchor) return;
			if (linkClickGuardRef.current.shouldSuppressClick()) {
				event.preventDefault();
				event.stopPropagation();
				return;
			}
			const href = anchor.getAttribute('data-href') ?? anchor.getAttribute('href');
			if (!href) return;
			event.preventDefault();
			event.stopPropagation();
			void openCardTitleLink(markdownContext.app, href, markdownContext.sourcePath).catch(
				(error: unknown) => {
					console.error('Failed to open kanban card link', error);
					new Notice('Failed to open card link.');
				},
			);
		};

		dragContainer?.addEventListener('dragstart', handleDragInteraction);
		dragContainer?.addEventListener('dragend', handleDragInteraction);
		host.addEventListener('click', handleClick);
		return () => {
			cancelled = true;
			renderComponent.unload();
			dragContainer?.removeEventListener('dragstart', handleDragInteraction);
			dragContainer?.removeEventListener('dragend', handleDragInteraction);
			host.removeEventListener('click', handleClick);
			host.replaceChildren();
		};
	}, [title, markdownContext.app, markdownContext.sourcePath]);

	return <span ref={hostRef} className="block pr-8 sm:pr-6 pointer-coarse:pr-8" />;
}
