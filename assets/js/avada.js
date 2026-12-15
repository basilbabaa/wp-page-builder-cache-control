/**
 * Mounts a Cache Control menu into the Avada Live builder toolbar.
 *
 * Avada's toolbar is icon-only, so instead of one icon per cache this adds a
 * single icon (left of Avada's "?" Support icon) that opens a small menu:
 * Clear All Caches, then each cache, then the uncached preview link.
 *
 * Avada renders the toolbar from an Underscore template and re-renders it when
 * the page changes (the Save button state lives in it), which wipes anything we
 * add. A light observer re-mounts the menu whenever it goes missing.
 *
 * Unsaved changes: clearing the cache before saving would show the old page, so
 * while Avada's Save button is armed the menu says to save first and the
 * buttons stay disabled.
 *
 * @package PageBuilderCacheControl
 */
( function () {
	'use strict';

	var LIST_SELECTOR = '.fusion-builder-live-toolbar li.additional-tools > ul';
	var UNSAVED_SELECTOR = '.fusion-builder-save-page[data-disabled="false"]';
	var FEEDBACK_MS = 2200;

	var data = window.pbccData;
	if ( ! data || ! Array.isArray( data.controls ) || ! data.controls.length ) {
		return;
	}

	var purgeControls = data.controls.filter( function ( control ) {
		return 'purge' === control.type;
	} );

	var TOGGLE_ICON =
		'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
		'<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8"/><path d="M4 3.5V8h4.5"/>' +
		'<path d="M4 13a8 8 0 0 0 14.6 4.5L20 16"/><path d="M20 20.5V16h-4.5"/>' +
		'</svg>';

	var ALL_ICON =
		'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
		'<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/><path d="M10 10v6M14 10v6"/>' +
		'</svg>';

	var isOpen = false;

	function unsaved() {
		return !! document.querySelector( UNSAVED_SELECTOR );
	}

	/**
	 * One row in the menu.
	 */
	function createRow( id, label, icon, onClick ) {
		var li = document.createElement( 'li' );
		li.className = 'pbcc-avada__row';
		li.dataset.pbccId = id;

		var button = document.createElement( 'button' );
		button.type = 'button';
		button.className = 'pbcc-avada__item';
		button.innerHTML =
			'<span class="pbcc-avada__icon">' + icon + '</span>' +
			'<span class="pbcc-avada__label"></span>';
		button.querySelector( '.pbcc-avada__label' ).textContent = label;
		button.addEventListener( 'click', function ( event ) {
			event.preventDefault();
			event.stopPropagation();
			if ( unsaved() ) {
				refreshUnsaved();
				return;
			}
			onClick( li, button, label );
		} );

		li.appendChild( button );
		return li;
	}

	function setState( li, state, message, label ) {
		var text = li.querySelector( '.pbcc-avada__label' );
		li.classList.remove( 'is-busy', 'is-success', 'is-error' );
		window.clearTimeout( li._pbccTimer );
		if ( state ) {
			li.classList.add( 'is-' + state );
		}
		if ( message ) {
			text.textContent = message;
		}
		if ( 'success' === state || 'error' === state ) {
			li._pbccTimer = window.setTimeout( function () {
				li.classList.remove( 'is-success', 'is-error' );
				text.textContent = label;
			}, FEEDBACK_MS );
		}
	}

	function post( url ) {
		return window
			.fetch( url, {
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
			} );
	}

	function purgeOne( control ) {
		return post( data.restUrl + encodeURIComponent( control.id ) ).catch( function ( error ) {
			return { success: false, message: error.message };
		} );
	}

	function onPurge( control ) {
		return function ( li, button, label ) {
			if ( li.classList.contains( 'is-busy' ) ) {
				return;
			}
			setState( li, 'busy', null, label );
			button.disabled = true;
			purgeOne( control ).then( function ( body ) {
				var ok = !! ( body && body.success );
				setState(
					li,
					ok ? 'success' : 'error',
					ok ? body.message : data.i18n.failed + ': ' + ( ( body && body.message ) || '' ),
					label
				);
				button.disabled = false;
			} );
		};
	}

	function onClearAll( li, button, label ) {
		if ( li.classList.contains( 'is-busy' ) ) {
			return;
		}
		setState( li, 'busy', null, label );
		button.disabled = true;

		// One after another, so a failure names the cache that failed.
		var failed = [];
		purgeControls
			.reduce( function ( chain, control ) {
				return chain.then( function () {
					return purgeOne( control ).then( function ( body ) {
						if ( ! body || ! body.success ) {
							failed.push( control.label );
						}
					} );
				} );
			}, Promise.resolve() )
			.then( function () {
				setState(
					li,
					failed.length ? 'error' : 'success',
					failed.length ? data.i18n.failed + ': ' + failed.join( ', ' ) : data.i18n.cleared,
					label
				);
				button.disabled = false;
			} );
	}

	function onPreview( li, button, label ) {
		if ( li.classList.contains( 'is-busy' ) ) {
			return;
		}
		setState( li, 'busy', null, label );
		button.disabled = true;
		post( data.previewUrl )
			.then( function ( body ) {
				if ( ! body || ! body.url ) {
					throw new Error( ( body && body.message ) || 'no link returned' );
				}
				return window.pbccCopyText( body.url ).then(
					function () {
						setState( li, 'success', data.i18n.copied, label );
					},
					function () {
						window.console.log( 'Uncached preview link:', body.url );
						setState( li, 'error', data.i18n.copyFailed, label );
					}
				);
			} )
			.catch( function ( error ) {
				setState( li, 'error', data.i18n.failed + ': ' + error.message, label );
			} )
			.finally( function () {
				button.disabled = false;
			} );
	}

	function buildMenu() {
		var menu = document.createElement( 'ul' );
		menu.className = 'pbcc-avada__menu';
		menu.setAttribute( 'role', 'menu' );

		var note = document.createElement( 'li' );
		note.className = 'pbcc-avada__note';
		note.textContent = data.i18n.unsaved;
		menu.appendChild( note );

		if ( purgeControls.length > 1 ) {
			var all = createRow( 'all', data.i18n.clearAll, ALL_ICON, onClearAll );
			all.classList.add( 'pbcc-avada__row--all' );
			menu.appendChild( all );
		}

		data.controls.forEach( function ( control ) {
			menu.appendChild(
				createRow(
					control.id,
					control.label,
					control.icon,
					'preview' === control.type ? onPreview : onPurge( control )
				)
			);
		} );

		return menu;
	}

	var root = null;

	function refreshUnsaved() {
		if ( root ) {
			root.classList.toggle( 'has-unsaved', unsaved() );
		}
	}

	function setOpen( open ) {
		isOpen = open;
		if ( ! root ) {
			return;
		}
		root.classList.toggle( 'is-open', open );
		var toggle = root.querySelector( '.pbcc-avada__toggle' );
		toggle.setAttribute( 'aria-expanded', open ? 'true' : 'false' );
		// Avada hides a .has-tooltip tooltip while the link is .active.
		toggle.classList.toggle( 'active', open );
		if ( open ) {
			refreshUnsaved();
		}
	}

	function buildRoot( list ) {
		var li = document.createElement( 'li' );
		li.className = 'pbcc-avada';

		var toggle = document.createElement( 'a' );
		toggle.href = '#';
		toggle.className = 'pbcc-avada__toggle has-tooltip';
		toggle.setAttribute( 'aria-label', data.i18n.menu );
		toggle.setAttribute( 'aria-haspopup', 'true' );
		toggle.setAttribute( 'aria-expanded', 'false' );
		toggle.innerHTML = TOGGLE_ICON;
		toggle.addEventListener( 'click', function ( event ) {
			event.preventDefault();
			event.stopPropagation();
			setOpen( ! isOpen );
		} );

		var menu = buildMenu();
		menu.addEventListener( 'click', function ( event ) {
			event.stopPropagation();
		} );

		// The menu takes the toolbar's own background, so it matches the bar.
		var bar = list.closest( '.fusion-builder-live-toolbar' );
		if ( bar ) {
			var bg = window.getComputedStyle( bar ).backgroundColor;
			if ( bg && 'rgba(0, 0, 0, 0)' !== bg && 'transparent' !== bg ) {
				li.style.setProperty( '--pbcc-avada-bg', bg );
			}
		}

		li.appendChild( toggle );
		li.appendChild( menu );
		return li;
	}

	/**
	 * Put the menu left of Avada's Support icon, re-using one element so its
	 * open state and any running feedback survive a toolbar re-render.
	 */
	function mount() {
		var list = document.querySelector( LIST_SELECTOR );
		if ( ! list || list.querySelector( '.pbcc-avada' ) ) {
			return;
		}
		if ( ! root ) {
			root = buildRoot( list );
		}
		var support = list.querySelector( ':scope > li.support' );
		list.insertBefore( root, support || list.firstChild );
		setOpen( isOpen );
	}

	var pending = false;
	function schedule() {
		if ( pending ) {
			return;
		}
		pending = true;
		window.requestAnimationFrame( function () {
			pending = false;
			mount();
			if ( isOpen ) {
				refreshUnsaved();
			}
		} );
	}

	function init() {
		mount();
		new MutationObserver( schedule ).observe( document.body, { childList: true, subtree: true, attributes: true, attributeFilter: [ 'data-disabled' ] } );

		document.addEventListener( 'click', function () {
			if ( isOpen ) {
				setOpen( false );
			}
		} );
		document.addEventListener( 'keydown', function ( event ) {
			if ( 'Escape' === event.key && isOpen ) {
				setOpen( false );
			}
		} );
	}

	if ( 'loading' === document.readyState ) {
		document.addEventListener( 'DOMContentLoaded', init );
	} else {
		init();
	}
} )();
