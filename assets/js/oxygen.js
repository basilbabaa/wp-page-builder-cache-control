/**
 * Mounts cache purge controls into the Oxygen (classic) builder top bar.
 *
 * Same controls and behaviour as the Bricks surface: one icon per cache, at the
 * leading edge of the right-hand group (just left of Undo / Redo). Oxygen's top
 * bar is server-rendered, so it is normally there on load; an observer covers a
 * slow AngularJS boot. Tooltips are our own (Oxygen's icons have none), and a
 * click hides the tip at once; results show in it for a moment.
 *
 * @package PageBuilderCacheControl
 */
( function () {
	'use strict';

	var ANCHOR_SELECTOR = '#oxygen-topbar .oxygen-undo-redo-menus';
	var FEEDBACK_MS = 1800;
	var OBSERVE_TIMEOUT_MS = 20000;

	var data = window.pbccData;

	if ( ! data || ! Array.isArray( data.controls ) || ! data.controls.length ) {
		return;
	}

	var STATE_ICONS = {
		success:
			'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 12.5 5 5L20 6.5"/></svg>',
		error:
			'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
	};

	/**
	 * Build one toolbar item.
	 *
	 * @param {{id:string,label:string,icon:string}} control Provider descriptor.
	 * @return {HTMLDivElement} The toolbar item.
	 */
	function createControl( control ) {
		var li = document.createElement( 'div' );

		li.className = 'pbcc-control';
		li.dataset.pbccProvider = control.id;
		li.setAttribute( 'data-pbcc-tip', control.label );
		li.setAttribute( 'data-pbcc-tip-pos', 'bottom' );

		var button = document.createElement( 'button' );

		button.type = 'button';
		button.className = 'pbcc-control__button';
		button.setAttribute( 'aria-label', control.label );
		button.innerHTML =
			'<span class="pbcc-control__icon pbcc-control__icon--default">' + control.icon + '</span>' +
			'<span class="pbcc-control__icon pbcc-control__icon--success">' + STATE_ICONS.success + '</span>' +
			'<span class="pbcc-control__icon pbcc-control__icon--error">' + STATE_ICONS.error + '</span>';

		button.addEventListener( 'click', function () {
			if ( 'preview' === control.type ) {
				copyPreviewLink( control, li, button );
				return;
			}

			purge( control, li, button );
		} );

		li.appendChild( button );

		return li;
	}

	/**
	 * Reset any prior state, then flag the new one and schedule a reset.
	 *
	 * @param {HTMLElement} li    Toolbar item.
	 * @param {string}      state One of busy, success, error, or empty to clear.
	 */
	function setState( li, state ) {
		li.classList.remove( 'is-busy', 'is-success', 'is-error' );

		// Always drop a pending reset. Without this, clicking again while the
		// previous cycle's timer is still running lets that old timer clear the
		// new result early.
		window.clearTimeout( li._pbccTimer );

		if ( ! state ) {
			return;
		}

		li.classList.add( 'is-' + state );

		if ( 'busy' === state ) {
			return;
		}

		li._pbccTimer = window.setTimeout( function () {
			li.classList.remove( 'is-success', 'is-error' );
			li.setAttribute( 'data-pbcc-tip', li.dataset.pbccLabel );
		}, FEEDBACK_MS );
	}

	/**
	 * Fire the purge request and reflect the outcome on the icon itself.
	 *
	 * @param {Object}      control Provider descriptor.
	 * @param {HTMLElement} li      Toolbar item.
	 * @param {HTMLElement} button  Clickable element.
	 */
	function purge( control, li, button ) {
		if ( li.classList.contains( 'is-busy' ) ) {
			return;
		}

		li.dataset.pbccLabel = control.label;
		setState( li, 'busy' );
		button.disabled = true;

		window
			.fetch( data.restUrl + encodeURIComponent( control.id ), {
				method: 'POST',
				credentials: 'same-origin',
				headers: {
					'X-WP-Nonce': data.nonce,
					'Content-Type': 'application/json'
				}
			} )
			.then( function ( response ) {
				return response.json().catch( function () {
					return { success: false, message: 'HTTP ' + response.status };
				} );
			} )
			.then( function ( body ) {
				var ok = !! ( body && body.success );

				li.setAttribute(
					'data-pbcc-tip',
					ok ? body.message : data.i18n.failed + ': ' + ( ( body && body.message ) || '' )
				);
				setState( li, ok ? 'success' : 'error' );
			} )
			.catch( function ( error ) {
				li.setAttribute( 'data-pbcc-tip', data.i18n.failed + ': ' + error.message );
				setState( li, 'error' );
			} )
			.finally( function () {
				button.disabled = false;
			} );
	}

	/**
	 * Mint an uncached-preview link and put it straight on the clipboard, so the
	 * next action is simply paste-into-incognito.
	 *
	 * @param {Object}      control Control descriptor.
	 * @param {HTMLElement} li      Toolbar item.
	 * @param {HTMLElement} button  Clickable element.
	 */
	function copyPreviewLink( control, li, button ) {
		if ( li.classList.contains( 'is-busy' ) ) {
			return;
		}

		li.dataset.pbccLabel = control.label;
		setState( li, 'busy' );
		button.disabled = true;

		window
			.fetch( data.previewUrl, {
				method: 'POST',
				credentials: 'same-origin',
				headers: {
					'X-WP-Nonce': data.nonce,
					'Content-Type': 'application/json'
				}
			} )
			.then( function ( response ) {
				return response.json();
			} )
			.then( function ( body ) {
				if ( ! body || ! body.url ) {
					throw new Error( ( body && body.message ) || 'no link returned' );
				}

				return window.pbccCopyText( body.url ).then(
					function () {
						li.setAttribute( 'data-pbcc-tip', data.i18n.copied );
						setState( li, 'success' );
					},
					function () {
						// Clipboard refused - surface the link so it is not lost.
						window.console.log( 'Uncached preview link:', body.url );
						li.setAttribute( 'data-pbcc-tip', data.i18n.copyFailed );
						setState( li, 'error' );
					}
				);
			} )
			.catch( function ( error ) {
				li.setAttribute( 'data-pbcc-tip', data.i18n.failed + ': ' + error.message );
				setState( li, 'error' );
			} )
			.finally( function () {
				button.disabled = false;
			} );
	}

	/**
	 * Put the controls in their own group just left of Undo / Redo.
	 *
	 * @param {HTMLElement} anchor Oxygen's undo/redo group.
	 */
	function mount( anchor ) {
		var bar = anchor.parentNode;
		if ( ! bar || bar.querySelector( '.pbcc-oxygen' ) ) {
			return;
		}
		var group = document.createElement( 'div' );
		group.className = 'oxygen-toolbar-menus pbcc-oxygen';
		data.controls.forEach( function ( control ) {
			group.appendChild( createControl( control ) );
		} );
		bar.insertBefore( group, anchor );
	}

	function init() {
		var existing = document.querySelector( ANCHOR_SELECTOR );
		if ( existing ) {
			mount( existing );
			return;
		}

		var observer = new MutationObserver( function () {
			var target = document.querySelector( ANCHOR_SELECTOR );
			if ( target ) {
				observer.disconnect();
				mount( target );
			}
		} );

		observer.observe( document.body, { childList: true, subtree: true } );

		window.setTimeout( function () {
			observer.disconnect();
		}, OBSERVE_TIMEOUT_MS );
	}

	if ( 'loading' === document.readyState ) {
		document.addEventListener( 'DOMContentLoaded', init );
	} else {
		init();
	}
} )();
