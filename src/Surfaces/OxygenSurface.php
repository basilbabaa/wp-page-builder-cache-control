<?php
/**
 * Oxygen (classic, 4.x) builder surface.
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

final class OxygenSurface implements Surface {

	public function id(): string {
		return 'oxygen';
	}

	/**
	 * Oxygen loads twice, like Bricks: the outer builder (?ct_builder=true), which
	 * holds the top bar, and the canvas iframe (&oxygen_iframe=true) rendering the
	 * page. Oxygen defines a constant for each on init; only the outer one counts.
	 */
	public function is_active(): bool {
		return defined( 'SHOW_CT_BUILDER' ) && SHOW_CT_BUILDER && ! defined( 'OXYGEN_IFRAME' );
	}

	public function register(): void {
		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue' ), 100 );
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
			'pbcc-oxygen',
			PBCC_URL . 'assets/css/oxygen.css',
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
			'pbcc-oxygen',
			PBCC_URL . 'assets/js/oxygen.js',
			array( 'pbcc-clipboard' ),
			PBCC_VERSION,
			true
		);

		wp_localize_script(
			'pbcc-oxygen',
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
