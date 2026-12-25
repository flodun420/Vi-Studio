# Vi Studio design system

The shared palette, spacing and reusable component classes live in web/design-system.css. UI text and accessible names remain in English. Use existing inline SVG icons from web/app.js with vi-button-icon and an accessible name.

Use vi-panel for surfaces, vi-button and vi-button-primary for actions, vi-input and vi-select for forms, vi-menu for contextual menus and vi-dialog for native dialogs. Use vi-notice and vi-notice-error for status and errors. Give status messages an appropriate live region. Use vi-loading with role=status for loading text.

Use native details and summary with vi-panel vi-collapsible for collapsible content. Use a native dialog with vi-dialog and an accessible label for modal windows. Floating nonmodal panels must retain their current positioning and focus behavior.

The CSS is a foundation for incremental adoption. Existing components retain their present behavior until migrated and tested. Avoid continuous decorative animations and respect reduced-motion preferences.

## Main shell (roadmap 1.2)

The persistent header and footer are defined in web/index.html and web/shell.css. Both are siblings of the main content that is replaced by render(). Five icon-only navigation buttons keep their internal route IDs and expose accessible labels and current-page state. Settings is at the left of the footer. The header offers context actions for chat, history, document saving and campaign creation.

The lower bar shows actual monitor readings and dashes for unavailable readings. Its mode control supports keyboard navigation. The music slot reserves the center for the future player. Quick Note, Vi, Activity Logs, the clock and memory release can be reordered using drag and drop or Alt+Left/Right while focused. Their saved order retains the existing browser storage key. Reload and Quit remain accessible at the far right. Narrow windows wrap the footer and header.

The Assistant portrait, Writer tools, campaign data and Builder placeholder follow their existing implementations until their respective redesign phases. The stylesheet and SVG icons require no new runtime packages.

## Dashboard widgets

The Dashboard and the full views it opens use the Violet night style, defined by the `--dw-*` variables in web/dashboard.css. Other pages keep their own appearance.

- A tile is a multiple of a 220 by 60 px cell with a 12 px gap: Small 220 by 60, Medium 220 by 204, Large 452 by 420. Corners are 24 px, 20 px in Small.
- Violet marks actions and selections. Cyan is reserved for Vi. Weather and Game Master have a colored tile; the other widgets only color their icon.
- Text keeps a contrast of at least 4.5 to 1. There is no background blur and no continuous decorative animation. Vi changes size in 350 ms, or at once with reduced motion.
- Content is built from the blocks of web/widget-blocks.js. Add a block type there rather than drawing inside a widget.
- A ring or a progress bar needs a real goal. A missing value shows as a dash, never as a made-up one.
