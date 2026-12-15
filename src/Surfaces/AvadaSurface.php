<?php
/**
 * Avada Live builder surface.
 *
 * @package PageBuilderCacheControl
 */

declare( strict_types=1 );

namespace PageBuilderCacheControl\Surfaces;

use PageBuilderCacheControl\Controls\Catalog;
use PageBuilderCacheControl\Controls\Control;
use PageBuilderCacheControl\Rest\Controller;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class AvadaSurface implements Surface {

	public function id(): string {
		return 'avada';
	}

	/**
	 * Avada Live loads twice, like Bricks: the outer builder frame (?fb-edit=1)
	 * that holds the toolbar, and the preview iframe rendering the page. Only the
	 * outer frame gets the controls, never the customer's page markup.
	 */
	public function is_active(): bool {
		if ( ! function_exists( 'fusion_is_builder_frame' ) || ! function_exists( 'fusion_is_preview_frame' ) ) {
			return false;
		}

		return fusion_is_builder_frame() && ! fusion_is_preview_frame();
	}

	/**
	 * Avada empties the script and style queues in its builder frame at
	 * wp_enqueue_scripts priority 100, then adds its own at 997. Enqueue after
	 * both, or the controls are thrown away.
	 */
	public function register(): void {
		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue' ), 1001 );
	}

	public function enqueue(): void {
		if ( ! $this->is_active() ) {
			return;
		}

		/** This mirrors the REST permission check - no controls without the capability. */
		if ( ! current_user_can( (string) apply_filters( 'pbcc/capability', 'manage_options' ) ) ) {
			return;
		}

		$controls = $this->controls();

		// Nothing installed that we can purge - render nothing at all.
		if ( empty( $controls ) ) {
			return;
		}

		wp_enqueue_style(
			'pbcc-avada',
			PBCC_URL . 'assets/css/avada.css',
			array(),
			PBCC_VERSION
		);

		wp_enqueue_script(
			'pbcc-clipboard',
			PBCC_URL . 'assets/js/clipboard.js',
			array(),
			PBCC_VERSION,
			true
		);

		wp_enqueue_script(
			'pbcc-avada',
			PBCC_URL . 'assets/js/avada.js',
			array( 'pbcc-clipboard' ),
			PBCC_VERSION,
			true
		);

		wp_localize_script(
			'pbcc-avada',
			'pbccData',
			array(
				'restUrl'    => esc_url_raw( rest_url( Controller::NAMESPACE . '/purge/' ) ),
				'previewUrl' => esc_url_raw( rest_url( Controller::NAMESPACE . '/preview-link' ) ),
				'nonce'      => wp_create_nonce( 'wp_rest' ),
				'controls'   => $controls,
				'i18n'       => array(
					'failed'     => __( 'Purge failed', 'wp-page-builder-cache-control' ),
					'copied'     => __( 'Link copied - paste into an incognito window', 'wp-page-builder-cache-control' ),
					'copyFailed' => __( 'Could not copy - link logged to the console', 'wp-page-builder-cache-control' ),
					'menu'       => __( 'Cache Control', 'wp-page-builder-cache-control' ),
					'clearAll'   => __( 'Clear All Caches', 'wp-page-builder-cache-control' ),
					'cleared'    => __( 'All caches cleared', 'wp-page-builder-cache-control' ),
					'unsaved'    => __( 'You have unsaved changes. Save first, then clear the cache.', 'wp-page-builder-cache-control' ),
				),
			)
		);
	}

	/**
	 * Shape the applicable controls for the front end.
	 *
	 * @return array<int,array<string,string>>
	 */
	private function controls(): array {
		return array_map(
			static fn( Control $control ): array => $control->to_array(),
			Catalog::all()
		);
	}
}
