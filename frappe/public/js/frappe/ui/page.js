// Copyright (c) 2015, Frappe Technologies Pvt. Ltd. and Contributors
// MIT License. See license.txt

/**
 * Make a standard page layout with a toolbar and title
 *
 * @param {Object} opts
 *
 * @param {string} opts.parent [HTMLElement] Parent element
 * @param {boolean} opts.single_column Whether to include sidebar
 * @param {string} [opts.title] Page title
 * @param {Object} [opts.make_page]
 *
 * @returns {frappe.ui.Page}
 */

/**
 * @typedef {Object} frappe.ui.Page
 */

frappe.ui.make_app_page = function (opts) {
	opts.parent.page = new frappe.ui.Page(opts);
	return opts.parent.page;
};

frappe.ui.pages = {};

frappe.ui.Page = class Page {
	constructor(opts) {
		$.extend(this, opts);

		this.set_document_title = true;
		this.buttons = {};
		this.fields_dict = {};
		this.views = {};

		this.make();
		frappe.ui.pages[frappe.get_route_str()] = this;
	}

	make() {
		this.wrapper = $(this.parent);
		this.add_main_section();
		this.setup_scroll_handler();
		this.setup_sidebar_toggle();
	}

	setup_scroll_handler() {
		let last_scroll = 0;
		$(window).scroll(
			frappe.utils.throttle(() => {
				$(".page-head").toggleClass("drop-shadow", !!document.documentElement.scrollTop);
				let current_scroll = document.documentElement.scrollTop;
				if (current_scroll > 0 && last_scroll <= current_scroll) {
					$(".page-head").css("top", "-15px");
				} else {
					$(".page-head").css("top", "var(--navbar-height)");
				}
				last_scroll = current_scroll;
			}, 500)
		);
	}

	get_empty_state(title, message, primary_action) {
		return $(`<div class="page-card-container">
  			<div class="page-card">
  				<div class="page-card-head">
  					<span class="indicator blue">
  						${title}</span>
  				</div>
  				<p>${message}</p>
  				<div>
  					<button class="btn btn-primary btn-sm">${primary_action}</button>
  				</div>
  			</div>
  		</div>`);
	}

	load_lib(callback) {
		frappe.require(this.required_libs, callback);
	}

	add_main_section() {
		$(frappe.render_template("page", {})).appendTo(this.wrapper);
		
		// Always use single column layout since we have a global sidebar
		this.add_view(
			"main",
			'<div class="layout-main">\
				<div class="layout-main-section-wrapper">\
					<div class="layout-main-section"></div>\
					<div class="layout-footer hide"></div>\
				</div>\
			</div>'
		);

		this.setup_page();
	}

	setup_page() {
		this.$title_area = this.wrapper.find(".title-area");

		this.$sub_title_area = this.wrapper.find("h6");

		if (this.title) this.set_title(this.title);

		if (this.icon) this.get_main_icon(this.icon);

		this.body = this.main = this.wrapper.find(".layout-main-section");
		this.container = this.wrapper.find(".page-body");
		this.sidebar = this.setup_global_sidebar(); // Use global sidebar with proper setup
		this.footer = this.wrapper.find(".layout-footer");
		this.indicator = this.wrapper.find(".indicator-pill");

		this.page_actions = this.wrapper.find(".page-actions");

		this.btn_primary = this.page_actions.find(".primary-action");
		this.btn_secondary = this.page_actions.find(".btn-secondary");

		this.menu = this.page_actions.find(".menu-btn-group .dropdown-menu");
		this.menu_btn_group = this.page_actions.find(".menu-btn-group");

		this.actions = this.page_actions.find(".actions-btn-group .dropdown-menu");
		this.actions_btn_group = this.page_actions.find(".actions-btn-group");

		this.standard_actions = this.page_actions.find(".standard-actions");
		this.custom_actions = this.page_actions.find(".custom-actions");

		this.page_form = $('<div class="page-form row hide"></div>').prependTo(this.main);
		this.inner_toolbar = this.custom_actions;
		this.icon_group = this.page_actions.find(".page-icon-group");

		if (this.make_page) {
			this.make_page();
		}

		this.card_layout && this.main.addClass("frappe-card");

		// keyboard shortcuts
		let menu_btn = this.menu_btn_group.find("button");
		menu_btn.attr("title", __("Menu")).tooltip({ delay: { show: 600, hide: 100 } });
		frappe.ui.keys
			.get_shortcut_group(this.page_actions[0])
			.add(menu_btn, menu_btn.find(".menu-btn-group-label"));

		let action_btn = this.actions_btn_group.find("button");
		frappe.ui.keys
			.get_shortcut_group(this.page_actions[0])
			.add(action_btn, action_btn.find(".actions-btn-group-label"));

		// https://axesslab.com/skip-links
		this.skip_link_to_main = $("<button>")
			.addClass("sr-only sr-only-focusable btn btn-primary-light my-2")
			.text(__("Navigate to main content"))
			.attr({ tabindex: 0, role: "link" })
			.on("click", (e) => {
				e.preventDefault();
				const main = this.main.get(0);
				main.setAttribute("tabindex", -1);
				main.focus();
				main.addEventListener(
					"blur",
					() => {
						main.removeAttribute("tabindex");
					},
					{ once: true }
				);
			})
			.appendTo(this.sidebar);
	}

	setup_sidebar_toggle() {
		// Sidebar toggle is now handled globally via the navbar buttons
		// This method is kept for compatibility but sidebar toggle functionality
		// is now managed by the global sidebar toggle buttons in the navbar
	}

	setup_overlay_sidebar() {
		this.sidebar.find(".close-sidebar").remove();
		let overlay_sidebar = this.sidebar.find(".overlay-sidebar").addClass("opened");
		$('<div class="close-sidebar">').hide().appendTo(this.sidebar).fadeIn();
		let scroll_container = $("html").css("overflow-y", "hidden");

		this.sidebar.find(".close-sidebar").on("click", (e) => this.close_sidebar(e));
		this.sidebar.on("click", "button:not(.dropdown-toggle)", (e) => this.close_sidebar(e));

		this.close_sidebar = () => {
			scroll_container.css("overflow-y", "");
			this.sidebar.find("div.close-sidebar").fadeOut(() => {
				overlay_sidebar
					.removeClass("opened")
					.find(".dropdown-toggle")
					.removeClass("text-muted");
			});
		};
	}

	update_sidebar_icon() {
		let sidebar_toggle = $(".page-head").find(".sidebar-toggle-btn");
		let sidebar_toggle_icon = sidebar_toggle.find(".sidebar-toggle-icon");
		let sidebar_wrapper = $("#left-sidebar");
		let is_sidebar_visible = !$(sidebar_wrapper).hasClass("collapsed");
		sidebar_toggle_icon.html(
			frappe.utils.icon(
				is_sidebar_visible ? "es-line-sidebar-collapse" : "es-line-sidebar-expand",
				"md"
			)
		);
	}

	setup_global_sidebar() {
		// Check if persistent sidebar is enabled in user settings (default: enabled)
		const persistentSidebar = frappe.boot.desk_settings?.persistent_sidebar !== 0;
		const globalSidebar = $("#left-sidebar .layout-side-section-content");
		
		// If persistent sidebar is disabled, use original behavior
		if (!persistentSidebar) {
			globalSidebar.empty();
			return this.setup_sidebar_methods(globalSidebar, persistentSidebar);
		}
		
		// Check if we have workspace data from frappe.workspace first
		const workspaceInstance = window.frappe && frappe.workspace;
		const hasActiveWorkspace = workspaceInstance && workspaceInstance.all_pages && workspaceInstance.all_pages.length > 0;
		
		// FIXED: Enhanced duplication detection - only check TOP-LEVEL containers
		// Don't count child sections inside workspace sidebar as duplicates
		const topLevelNavigationElements = globalSidebar.children('.desk-sidebar, .standard-sidebar-section');
		const preservedElements = globalSidebar.find('[data-preserved="true"]');
		const hasDuplicates = topLevelNavigationElements.length > 1;
		const hasPreservedNavigation = preservedElements.length > 0;
		
		// Check if we have active workspace content (desk-sidebar with content)
		const workspaceContent = globalSidebar.find('.desk-sidebar');
		const hasWorkspaceContent = workspaceContent.length > 0 && 
			(workspaceContent.find('.standard-sidebar-section').length > 0 || 
			 workspaceContent.find('.sidebar-item-container').length > 0);
		
		// Save current workspace content before any clearing
		let workspaceBackup = null;
		if (hasWorkspaceContent) {
			workspaceBackup = workspaceContent.clone(true);
		}
		
		// NAVIGATION FIX: If we have active workspace but no sidebar content, immediately restore it
		if (hasActiveWorkspace && !hasWorkspaceContent && !hasPreservedNavigation) {
			try {
				this.buildWorkspaceNavigationFromActive(globalSidebar);
				return this.setup_sidebar_methods(globalSidebar, persistentSidebar);
			} catch (error) {
				console.error('Error in buildWorkspaceNavigationFromActive:', error);
			}
		}
		
		// Get preserved navigation reference (for restoration)
		let preservedNavigation = null;
		if (hasPreservedNavigation) {
			preservedNavigation = preservedElements.first();
		}
		
		// Step 1: Clean up duplicates if they exist
		if (hasDuplicates) {
			// Remove all navigation elements except the preserved one (if any)
			if (hasPreservedNavigation) {
				globalSidebar.find('.desk-sidebar, .standard-sidebar-section').not('[data-preserved="true"]').remove();
			} else {
				// Keep only the first top-level navigation element and mark it as preserved
				const firstNavigation = topLevelNavigationElements.first();
				firstNavigation.attr('data-preserved', 'true');
				preservedNavigation = firstNavigation;
				
				// Remove PERSONAL sections from the kept navigation
				firstNavigation.find('[data-title="Personal"]').remove();
				firstNavigation.find('.standard-sidebar-section').each(function() {
					const title = $(this).attr('data-title');
					if (title && title !== 'Public') {
						$(this).remove();
					}
				});
				
				// Remove all other TOP-LEVEL navigation elements (duplicates)
				topLevelNavigationElements.not('[data-preserved="true"]').remove();
			}
			
			// Always remove form/list/module sidebars
			globalSidebar.find('.form-sidebar, .list-sidebar, .module-sidebar').remove();
			
			// Clear any workspace editing classes
			globalSidebar.removeClass("show-control");
			$("#left-sidebar .desk-sidebar").removeClass("show-hidden-workspaces show-control");
			
			return this.setup_sidebar_methods(globalSidebar, persistentSidebar);
		}
		
		// Step 2: Handle preservation when no duplicates exist
		const hasNavigationContent = topLevelNavigationElements.length > 0;
		
		if (hasNavigationContent && !hasPreservedNavigation) {
			// DON'T clear workspace content that's actively being used
			if (hasWorkspaceContent) {
				// Mark the workspace content as preserved to prevent future clearing
				workspaceContent.attr('data-preserved', 'true');
				workspaceContent.attr('data-workspace-sidebar', 'true');
				// Remove PERSONAL sections from workspace content
				workspaceContent.find('[data-title="Personal"]').remove();
				workspaceContent.find('.standard-sidebar-section').each(function() {
					const title = $(this).attr('data-title');
					if (title && title !== 'Public') {
						$(this).remove();
					}
				});
			} else {
				// Preserve the existing navigation content only if it's not workspace content
				const originalNavigation = topLevelNavigationElements.first();
				preservedNavigation = originalNavigation.clone(true);
				preservedNavigation.attr('data-preserved', 'true');
				
				// Remove PERSONAL sections completely from preserved navigation
				preservedNavigation.find('[data-title="Personal"]').remove();
				preservedNavigation.find('.standard-sidebar-section').each(function() {
					const title = $(this).attr('data-title');
					if (title && title !== 'Public') {
						$(this).remove();
					}
				});
				
				// Clear the sidebar and add preserved navigation
				globalSidebar.empty();
				globalSidebar.append(preservedNavigation);
			}
		} else if (hasPreservedNavigation) {
			// Already have preserved navigation, just remove non-navigation sidebars
			globalSidebar.find('.form-sidebar, .list-sidebar, .module-sidebar').remove();
		} else if (!hasNavigationContent && hasPreservedNavigation) {
			// No current navigation but we have preserved - keep preserved
			// Remove only non-navigation sidebars
			globalSidebar.find('.form-sidebar, .list-sidebar, .module-sidebar').remove();
		} else {
			// No navigation content at all and no preserved navigation
			// This happens on non-workspace pages - don't clear completely, check if we have stored navigation
			const storedNavigation = this.getStoredNavigation();
			if (storedNavigation) {
				globalSidebar.empty();
				globalSidebar.append(storedNavigation);
			} else {
				// NAVIGATION FIX: If we have active workspace, build from it immediately
				if (hasActiveWorkspace) {
					try {
						this.buildWorkspaceNavigationFromActive(globalSidebar);
					} catch (error) {
						console.error('Error in fallback workspace build:', error);
						// Try to restore from backup
						if (workspaceBackup && workspaceBackup.length > 0) {
							globalSidebar.empty();
							globalSidebar.append(workspaceBackup);
						} else {
							// Only remove non-navigation sidebars to avoid clearing everything
							globalSidebar.find('.form-sidebar, .list-sidebar, .module-sidebar').remove();
							
							// Schedule initialization for list/form pages
							this.scheduleWorkspaceInitialization();
						}
					}
				} else {
					// Try to restore from backup
					if (workspaceBackup && workspaceBackup.length > 0) {
						globalSidebar.empty();
						globalSidebar.append(workspaceBackup);
					} else {
						// Only remove non-navigation sidebars to avoid clearing everything
						globalSidebar.find('.form-sidebar, .list-sidebar, .module-sidebar').remove();
						
						// Schedule initialization for list/form pages
						this.scheduleWorkspaceInitialization();
					}
				}
			}
		}
		
		// Clear any workspace editing classes when switching to non-workspace pages
		globalSidebar.removeClass("show-control");
		$("#left-sidebar .desk-sidebar").removeClass("show-hidden-workspaces show-control");
		
		return this.setup_sidebar_methods(globalSidebar, persistentSidebar);
	}

	getStoredNavigation() {
		// Try to get navigation from any existing preserved elements globally
		const allPreserved = $('[data-preserved="true"]');
		if (allPreserved.length > 0) {
			return allPreserved.first().clone(true);
		}
		
		// ENHANCED: Try to restore from backup before initializing fresh
		const restoredFromBackup = this.restoreWorkspaceFromBackup();
		if (restoredFromBackup) {
			return restoredFromBackup;
		}
		
		// If no preserved navigation exists, check if we need to initialize workspace navigation
		if (frappe.boot.desk_settings?.persistent_sidebar !== 0) {
			this.initializeWorkspaceNavigation();
		}
		
		return null;
	}

	buildWorkspaceNavigationFromActive(globalSidebar) {
		// Build workspace navigation immediately from the active frappe.workspace instance
		if (!frappe.workspace || !frappe.workspace.all_pages) {
			return;
		}
		
		// Create the desk sidebar container
		const workspaceNav = $('<div class="desk-sidebar list-unstyled sidebar-menu" data-preserved="true" data-workspace-sidebar="true"></div>');
		
		// Use the workspace's existing sidebar building logic
		if (frappe.workspace.sidebar_categories && frappe.workspace.public_pages) {
			try {
				// Temporarily set the sidebar to our new element
				const originalSidebar = frappe.workspace.sidebar;
				frappe.workspace.sidebar = workspaceNav;
				
				// Build the sections using workspace logic
				frappe.workspace.sidebar_categories.forEach((category) => {
					let root_pages = frappe.workspace.public_pages.filter(
						(page) => page.parent_page == "" || page.parent_page == null
					);
					if (category.id != "Public") {
						root_pages = frappe.workspace.private_pages.filter(
							(page) => page.parent_page == "" || page.parent_page == null
						);
					}
					root_pages = root_pages.uniqBy((d) => d.title);
					frappe.workspace.build_sidebar_section(category, root_pages);
				});
				
				// Restore original sidebar reference
				frappe.workspace.sidebar = originalSidebar;
				
			} catch (error) {
				console.error('Error building workspace navigation:', error);
				// Fallback to simple structure
				this.buildSimpleWorkspaceNavigation(workspaceNav);
			}
		} else {
			// Fallback to simple structure
			this.buildSimpleWorkspaceNavigation(workspaceNav);
		}
		
		// Clear and add the new navigation
		globalSidebar.empty();
		globalSidebar.append(workspaceNav);
		
	}

	buildSimpleWorkspaceNavigation(container) {
		// Build a simple workspace navigation as fallback
		const pages = frappe.workspace.public_pages || frappe.workspace.all_pages.filter(page => page.public);
		
		if (pages && pages.length > 0) {
			let navHTML = '<div class="standard-sidebar-section" data-title="Public">';
			navHTML += '<button class="btn-reset standard-sidebar-label">';
			navHTML += '<span>Public</span></button>';
			
			pages.forEach(page => {
				navHTML += `
					<div class="sidebar-item-container">
						<div class="desk-sidebar-item standard-sidebar-item">
							<a href="/app/${frappe.router.slug(page.title || page.name)}" class="item-anchor">
								<span class="sidebar-item-icon">${frappe.utils.icon(page.icon || "folder-normal", "md")}</span>
								<span class="sidebar-item-label">${page.title || page.name}</span>
							</a>
						</div>
					</div>
				`;
			});
			navHTML += '</div>';
			
			container.html(navHTML);
		}
	}

	scheduleWorkspaceInitialization() {
		// Schedule workspace initialization with a delay to ensure page is ready
		const currentRoute = frappe.get_route_str();
		if (currentRoute.startsWith('List/') || currentRoute.startsWith('Form/') || currentRoute.startsWith('Workspaces/')) {
			setTimeout(() => {
				this.initializeWorkspaceNavigation();
			}, 100);
		}
	}

	initializeWorkspaceNavigation() {
		// Enhanced workspace navigation initialization for better navigation support
		const globalSidebar = $("#left-sidebar .layout-side-section-content");
		const existingWorkspace = globalSidebar.find('[data-workspace-sidebar="true"]');
		const currentRoute = frappe.get_route_str();
		
		// Only initialize if we don't already have workspace navigation and we're on a desk page (including workspace pages)
		if (existingWorkspace.length === 0 && (currentRoute.startsWith('List/') || currentRoute.startsWith('Form/') || currentRoute.startsWith('Workspaces/'))) {
			
			// ENHANCED: Try to build from active workspace data first
			if (frappe.workspace && frappe.workspace.all_pages && frappe.workspace.all_pages.length > 0) {
				this.buildWorkspaceNavigationFromActive(globalSidebar);
				return;
			}
			
			// Create a minimal workspace navigation structure for loading
			const workspaceNav = $(`<div class="desk-sidebar list-unstyled sidebar-menu" data-preserved="true" data-workspace-sidebar="true"></div>`);
			
			// Add a loading message while workspace data loads
			workspaceNav.html(`
				<div class="sidebar-item-container">
					<div class="desk-sidebar-item standard-sidebar-item">
						<span class="sidebar-item-label text-muted">Loading workspace navigation...</span>
					</div>
				</div>
			`);
			
			globalSidebar.prepend(workspaceNav);
			
			// Asynchronously load actual workspace data
			setTimeout(() => {
				this.loadWorkspaceNavigationData(workspaceNav);
			}, 100);
		} else if (existingWorkspace.length > 0) {
			// Check if existing workspace navigation has content
			const hasContent = existingWorkspace.find('.standard-sidebar-section, .sidebar-item-container').length > 0;
			if (!hasContent && frappe.workspace && frappe.workspace.all_pages) {
				this.buildWorkspaceNavigationFromActive(globalSidebar);
			}
		} else {
		}
	}

	async loadWorkspaceNavigationData(navElement) {
		try {
			// Fetch workspace data using the same method as the workspace page
			const response = await frappe.call({
				method: "frappe.desk.desktop.get_workspace_sidebar_items"
			});
			
			if (response.message && response.message.pages) {
				const pages = response.message.pages.filter(page => page.public);
				if (pages.length > 0) {
					// Build simple navigation structure
					let navHTML = '<div class="standard-sidebar-section" data-title="Public">';
					navHTML += '<button class="btn-reset standard-sidebar-label">';
					navHTML += '<span>Public</span></button>';
					
					pages.forEach(page => {
						navHTML += `
							<div class="sidebar-item-container">
								<div class="desk-sidebar-item standard-sidebar-item">
									<a href="/app/${frappe.router.slug(page.title)}" class="item-anchor">
										<span class="sidebar-item-icon">${frappe.utils.icon(page.icon || "folder-normal", "md")}</span>
										<span class="sidebar-item-label">${page.title}</span>
									</a>
								</div>
							</div>
						`;
					});
					navHTML += '</div>';
					
					navElement.html(navHTML);
				}
			}
		} catch (error) {
			console.error('Error loading workspace navigation:', error);
			// Keep the loading message on error
		}
	}

	// Debug method to verify sidebar status
	verifySidebarStatus() {
		const globalSidebar = $("#left-sidebar .layout-side-section-content");
		const persistentSidebar = frappe.boot.desk_settings?.persistent_sidebar !== 0;
		
		const status = {
			persistentSidebarEnabled: persistentSidebar,
			currentRoute: frappe.get_route_str(),
			globalSidebarExists: globalSidebar.length > 0,
			workspaceNavigation: globalSidebar.find('[data-workspace-sidebar="true"]').length,
			preservedElements: globalSidebar.find('[data-preserved="true"]').length,
			listSidebars: globalSidebar.find('.list-sidebar').length,
			formSidebars: globalSidebar.find('.form-sidebar').length,
			moduleSidebars: globalSidebar.find('.module-sidebar').length,
			totalSidebarContent: globalSidebar.html().length,
			isNavigationVisible: globalSidebar.find('[data-workspace-sidebar="true"]').is(':visible')
		};
		
		return status;
	}

	setup_sidebar_methods(globalSidebar, persistentSidebar) {
		// Re-enable DOM monitoring for persistent sidebar to prevent duplications
		if (persistentSidebar) {
			this.startSidebarMonitoring();
		}
		
		// ENHANCED: Add global workspace backup system
		this.setupWorkspaceBackupSystem();
		
		// Return a jQuery object that behaves like the old sidebar
		// Add methods that existing code expects
		globalSidebar.empty = function() {
			// If persistent sidebar is enabled, only remove non-navigation sidebars
			if (persistentSidebar) {
				$(this).find('.form-sidebar, .list-sidebar, .module-sidebar').remove();
			} else {
				// Original behavior - clear everything
				$(this).html('');
			}
			return this;
		};
		
		globalSidebar.addClass = function(className) {
			$(this).addClass(className);
			return this;
		};
		
		globalSidebar.removeClass = function(className) {
			$(this).removeClass(className);
			return this;
		};
		
		return globalSidebar;
	}

	setupWorkspaceBackupSystem() {
		// Create a global backup system for workspace navigation
		if (this.workspaceBackupSystemActive) return;
		this.workspaceBackupSystemActive = true;
		
		// Store workspace navigation in sessionStorage before any navigation
		const backupWorkspaceContent = () => {
			const globalSidebar = $("#left-sidebar .layout-side-section-content");
			const workspaceContent = globalSidebar.find('[data-workspace-sidebar="true"]');
			
			if (workspaceContent.length > 0 && workspaceContent.html().length > 1000) {
				const backupData = {
					html: workspaceContent.html(),
					attributes: {
						'data-preserved': workspaceContent.attr('data-preserved'),
						'data-workspace-sidebar': workspaceContent.attr('data-workspace-sidebar'),
						'class': workspaceContent.attr('class')
					},
					timestamp: new Date().toISOString(),
					route: frappe.get_route_str()
				};
				
				try {
					sessionStorage.setItem('frappe_workspace_backup', JSON.stringify(backupData));
				} catch (error) {
					console.warn('Failed to backup workspace content:', error);
				}
			}
		};
		
		// Backup before navigation events
		$(document).on('frappe:before_route', backupWorkspaceContent);
		
		// Backup on page visibility change (covers more navigation cases)
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'hidden') {
				backupWorkspaceContent();
			}
		});
		
		// Backup on beforeunload
		window.addEventListener('beforeunload', backupWorkspaceContent);
		
	}

	restoreWorkspaceFromBackup() {
		// Attempt to restore workspace navigation from backup
		try {
			const backupData = sessionStorage.getItem('frappe_workspace_backup');
			if (!backupData) {
				return null;
			}
			
			const backup = JSON.parse(backupData);
			const backupAge = new Date() - new Date(backup.timestamp);
			
			// Only use backup if it's recent (within 5 minutes)
			if (backupAge > 5 * 60 * 1000) {
				sessionStorage.removeItem('frappe_workspace_backup');
				return null;
			}
			
			// Create the restored element
			const restoredElement = $('<div class="desk-sidebar list-unstyled sidebar-menu"></div>');
			
			// Set attributes from backup
			Object.keys(backup.attributes).forEach(attr => {
				if (backup.attributes[attr]) {
					restoredElement.attr(attr, backup.attributes[attr]);
				}
			});
			
			// Set content
			restoredElement.html(backup.html);
			
			return restoredElement;
			
		} catch (error) {
			console.error('Error restoring workspace backup:', error);
			sessionStorage.removeItem('frappe_workspace_backup');
			return null;
		}
	}

	startSidebarMonitoring() {
		// Prevent excessive monitoring by limiting checks
		if (this.sidebarMonitoringActive) return;
		this.sidebarMonitoringActive = true;
		
		// Check for duplications every 2 seconds
		this.sidebarMonitorInterval = setInterval(() => {
			const globalSidebar = $("#left-sidebar .layout-side-section-content");
			
			// FIXED: Only check top-level navigation containers, not their children
			const topLevelNavElements = globalSidebar.children('.desk-sidebar, .standard-sidebar-section');
			
			// Also check for workspace content that should be preserved
			const workspaceElements = globalSidebar.find('[data-workspace-sidebar="true"]');
			
			// Don't interfere with workspace content that has proper markers
			if (workspaceElements.length > 0) {
				// Just remove non-navigation sidebars and return
				globalSidebar.find('.form-sidebar, .list-sidebar, .module-sidebar').remove();
				return;
			}
			
			// Only clean up if there are actually multiple top-level containers
			if (topLevelNavElements.length > 1) {
				const preservedElement = topLevelNavElements.filter('[data-preserved="true"]').first();
				
				if (preservedElement.length > 0) {
					// Keep only the preserved navigation
					topLevelNavElements.not('[data-preserved="true"]').remove();
				} else {
					// No preserved element, keep first and mark as preserved
					const firstElement = topLevelNavElements.first();
					firstElement.attr('data-preserved', 'true');
					// Remove PERSONAL sections
					firstElement.find('[data-title="Personal"]').remove();
					firstElement.find('.standard-sidebar-section').each(function() {
						const title = $(this).attr('data-title');
						if (title && title !== 'Public') {
							$(this).remove();
						}
					});
					// Remove other duplicates
					topLevelNavElements.not(':first').remove();
				}
			}
			
			// Always remove form/list/module sidebars
			globalSidebar.find('.form-sidebar, .list-sidebar, .module-sidebar').remove();
		}, 2000);
		
		// Stop monitoring after 30 seconds to prevent resource usage
		setTimeout(() => {
			if (this.sidebarMonitorInterval) {
				clearInterval(this.sidebarMonitorInterval);
				this.sidebarMonitoringActive = false;
			}
		}, 30000);
	}

	set_indicator(label, color) {
		this.clear_indicator().removeClass("hide").html(`<span>${label}</span>`).addClass(color);
	}

	add_action_icon(icon, click, css_class = "", tooltip_label) {
		const button = $(`
			<button class="text-muted btn btn-default ${css_class} icon-btn">
				${frappe.utils.icon(icon)}
			</button>
		`);
		// ideally, we should pass tooltip_label this is just safe gaurd.
		if (!tooltip_label) {
			if (icon.startsWith("es-")) {
				icon = icon.replace("es-line-", "");
				icon = icon.replace("es-solid-", "");
				icon = icon.replace("es-small-", "");
			}
			tooltip_label = frappe.unscrub(icon);
		}

		button.appendTo(this.icon_group.removeClass("hide"));
		button.click(click);
		button
			.attr("title", __(tooltip_label))
			.tooltip({ delay: { show: 600, hide: 100 }, trigger: "hover" });

		return button;
	}

	clear_indicator() {
		return this.indicator
			.removeClass()
			.addClass("indicator-pill no-indicator-dot whitespace-nowrap hide");
	}

	get_icon_label(icon, label) {
		let icon_name = icon;
		let size = "xs";
		if (typeof icon === "object") {
			icon_name = icon.icon;
			size = icon.size || "xs";
		}
		return `${icon ? frappe.utils.icon(icon_name, size) : ""} <span class="hidden-xs"> ${__(
			label
		)} </span>`;
	}

	set_action(btn, opts) {
		let me = this;
		if (opts.icon) {
			opts.iconHTML = this.get_icon_label(opts.icon, opts.label);
		}

		this.clear_action_of(btn);

		btn.removeClass("hide")
			.prop("disabled", false)
			.html(opts.iconHTML || opts.label)
			.attr("data-label", opts.label)
			.on("click", function () {
				let response = opts.click.apply(this, [btn]);
				me.btn_disable_enable(btn, response);
			});

		if (opts.working_label) {
			btn.attr("data-working-label", opts.working_label);
		}

		// alt shortcuts
		let text_span = btn.find("span");
		frappe.ui.keys.get_shortcut_group(this).add(btn, text_span.length ? text_span : btn);
	}

	set_primary_action(label, click, icon, working_label) {
		this.set_action(this.btn_primary, {
			label: label,
			click: click,
			icon: icon,
			working_label: working_label,
		});
		return this.btn_primary;
	}

	set_secondary_action(label, click, icon, working_label) {
		this.set_action(this.btn_secondary, {
			label: label,
			click: click,
			icon: icon,
			working_label: working_label,
		});

		return this.btn_secondary;
	}

	clear_action_of(btn) {
		btn.addClass("hide").unbind("click").removeAttr("data-working-label");
	}

	clear_primary_action() {
		this.clear_action_of(this.btn_primary);
	}

	clear_secondary_action() {
		this.clear_action_of(this.btn_secondary);
	}

	clear_actions() {
		this.clear_primary_action();
		this.clear_secondary_action();
	}

	clear_custom_actions() {
		this.custom_actions.addClass("hide").empty();
	}

	clear_icons() {
		this.icon_group.addClass("hide").empty();
	}

	//--- Menu --//

	add_menu_item(label, click, standard, shortcut, show_parent) {
		return this.add_dropdown_item({
			label,
			click,
			standard,
			parent: this.menu,
			shortcut,
			show_parent,
		});
	}

	add_custom_menu_item(parent, label, click, standard, shortcut, icon = null) {
		return this.add_dropdown_item({
			label,
			click,
			standard,
			parent: parent,
			shortcut,
			icon,
		});
	}

	clear_menu() {
		this.clear_btn_group(this.menu);
	}

	show_menu() {
		this.menu_btn_group.removeClass("hide");
	}

	hide_menu() {
		this.menu_btn_group.addClass("hide");
	}

	show_icon_group() {
		this.icon_group.removeClass("hide");
	}

	hide_icon_group() {
		this.icon_group.addClass("hide");
	}

	//--- Actions Menu--//

	show_actions_menu() {
		this.actions_btn_group.removeClass("hide");
	}

	hide_actions_menu() {
		this.actions_btn_group.addClass("hide");
	}

	add_action_item(label, click, standard) {
		return this.add_dropdown_item({
			label,
			click,
			standard,
			parent: this.actions,
		});
	}

	add_actions_menu_item(label, click, standard, shortcut) {
		return this.add_dropdown_item({
			label,
			click,
			standard,
			shortcut,
			parent: this.actions,
			show_parent: false,
		});
	}

	clear_actions_menu() {
		this.clear_btn_group(this.actions);
	}

	//-- Generic --//

	/*
	 * Add label to given drop down menu. If label, is already contained in the drop
	 * down menu, it will be ignored.
	 * @param {string} label - Text for the drop down menu
	 * @param {function} click - function to be called when `label` is clicked
	 * @param {Boolean} standard
	 * @param {object} parent - DOM object representing the parent of the drop down item lists
	 * @param {string} shortcut - Keyboard shortcut associated with the element
	 * @param {Boolean} show_parent - Whether to show the dropdown button if dropdown item is added
	 */
	add_dropdown_item({
		label,
		click,
		standard,
		parent,
		shortcut,
		show_parent = true,
		icon = null,
	}) {
		if (show_parent) {
			parent.parent().removeClass("hide hidden-xl");
		}

		let $link = this.is_in_group_button_dropdown(parent, "li > a.grey-link > span", label);
		if ($link) return $link;

		let $li;
		let $icon = ``;

		if (icon) {
			$icon = `<span class="menu-item-icon">${frappe.utils.icon(icon)}</span>`;
		}

		if (shortcut) {
			let shortcut_obj = this.prepare_shortcut_obj(shortcut, click, label);
			$li = $(`
				<li>
					<a class="grey-link dropdown-item" href="#" onClick="return false;">
						${$icon}
						<span class="menu-item-label">${label}</span>
						<kbd class="pull-right">
							<span>${shortcut_obj.shortcut_label}</span>
						</kbd>
					</a>
				</li>
			`);
			frappe.ui.keys.add_shortcut(shortcut_obj);
		} else {
			$li = $(`
				<li>
					<a class="grey-link dropdown-item" href="#" onClick="return false;">
						${$icon}
						<span class="menu-item-label">${label}</span>
					</a>
				</li>
			`);
		}

		$link = $li.find("a").on("click", (e) => {
			if (e.ctrlKey || e.metaKey) {
				frappe.open_in_new_tab = true;
			}
			return click();
		});

		if (standard) {
			$li.appendTo(parent);
		} else {
			this.divider = parent.find(".dropdown-divider");
			if (!this.divider.length) {
				this.divider = $('<li class="dropdown-divider user-action"></li>').prependTo(
					parent
				);
			}
			$li.addClass("user-action").insertBefore(this.divider);
		}

		// alt shortcut
		frappe.ui.keys
			.get_shortcut_group(parent.get(0))
			.add($link, $link.find(".menu-item-label"));

		return $link;
	}

	prepare_shortcut_obj(shortcut, click, label) {
		let shortcut_obj;
		// convert to object, if shortcut string passed
		if (typeof shortcut === "string") {
			shortcut_obj = { shortcut };
		} else {
			shortcut_obj = shortcut;
		}
		// label
		if (frappe.utils.is_mac()) {
			shortcut_obj.shortcut_label = shortcut_obj.shortcut
				.replace("Ctrl", "⌘")
				.replace("Alt", "⌥");
		} else {
			shortcut_obj.shortcut_label = shortcut_obj.shortcut;
		}

		shortcut_obj.shortcut_label = shortcut_obj.shortcut_label.replace("Shift", "⇧");

		// actual shortcut string
		shortcut_obj.shortcut = shortcut_obj.shortcut.toLowerCase();
		// action is button click
		if (!shortcut_obj.action) {
			shortcut_obj.action = click;
		}
		// shortcut description can be button label
		if (!shortcut_obj.description) {
			shortcut_obj.description = label;
		}
		// page
		shortcut_obj.page = this;
		return shortcut_obj;
	}

	/*
	 * Check if there already exists a button with a specified label in a specified button group
	 * @param {object} parent - This should be the `ul` of the button group.
	 * @param {string} selector - CSS Selector of the button to be searched for. By default, it is `li`.
	 * @param {string} label - Label of the button
	 */
	is_in_group_button_dropdown(parent, selector, label) {
		if (!selector) selector = "li";

		if (!label || !parent) return false;

		const item_selector = `${selector}[data-label="${encodeURIComponent(label)}"]`;

		const existing_items = $(parent).find(item_selector);
		return existing_items?.length > 0 && existing_items;
	}

	clear_btn_group(parent) {
		parent.empty();
		parent.parent().addClass("hide");
	}

	add_divider() {
		return $('<li class="dropdown-divider"></li>').appendTo(this.menu);
	}

	get_or_add_inner_group_button(label) {
		var $group = this.inner_toolbar.find(
			`.inner-group-button[data-label="${encodeURIComponent(label)}"]`
		);
		if (!$group.length) {
			$group = $(
				`<div class="inner-group-button" data-label="${encodeURIComponent(label)}">
					<button type="button" class="btn btn-default ellipsis" data-toggle="dropdown" aria-haspopup="true" aria-expanded="false">
						${label}
						${frappe.utils.icon("select", "xs")}
					</button>
					<div role="menu" class="dropdown-menu"></div>
				</div>`
			).appendTo(this.inner_toolbar);
		}
		return $group;
	}

	get_inner_group_button(label) {
		return this.inner_toolbar.find(
			`.inner-group-button[data-label="${encodeURIComponent(label)}"]`
		);
	}

	set_inner_btn_group_as_primary(label) {
		this.get_or_add_inner_group_button(label)
			.find("button")
			.removeClass("btn-default")
			.addClass("btn-primary");
	}

	btn_disable_enable(btn, response) {
		if (response && response.then) {
			btn.prop("disabled", true);
			response.then(() => {
				btn.prop("disabled", false);
			});
		} else if (response && response.always) {
			btn.prop("disabled", true);
			response.always(() => {
				btn.prop("disabled", false);
			});
		}
	}

	/*
	 * Add button to button group. If there exists another button with the same label,
	 * `add_inner_button` will not add the new button to the button group even if the callback
	 * function is different.
	 *
	 * @param {string} label - Label of the button to be added to the group
	 * @param {object} action - function to be called when button is clicked
	 * @param {string} group - Label of the group button
	 */
	add_inner_button(label, action, group, type = "default") {
		var me = this;
		let _action = function () {
			let btn = $(this);
			let response = action();
			me.btn_disable_enable(btn, response);
		};
		// Add actions as menu item in Mobile View
		let menu_item_label = group ? `${group} > ${label}` : label;
		let menu_item = this.add_menu_item(menu_item_label, _action, false, false, false);
		menu_item.parent().addClass("hidden-xl");
		if (this.menu_btn_group.hasClass("hide")) {
			this.menu_btn_group.removeClass("hide").addClass("hidden-xl");
		}

		if (group) {
			var $group = this.get_or_add_inner_group_button(group);
			$(this.inner_toolbar).removeClass("hide");

			if (!this.is_in_group_button_dropdown($group.find(".dropdown-menu"), "a", label)) {
				return $(
					`<a class="dropdown-item" href="#" onclick="return false;" data-label="${encodeURIComponent(
						label
					)}">${label}</a>`
				)
					.on("click", _action)
					.appendTo($group.find(".dropdown-menu"));
			}
		} else {
			let button = this.inner_toolbar.find(
				`button[data-label="${encodeURIComponent(label)}"]`
			);
			if (button.length == 0) {
				button = $(`<button data-label="${encodeURIComponent(
					label
				)}" class="btn btn-${type} ellipsis">
					${__(label)}
				</button>`);
				button.on("click", _action);
				button.appendTo(this.inner_toolbar.removeClass("hide"));
			}
			return button;
		}
	}

	remove_inner_button(label, group) {
		if (typeof label === "string") {
			label = [label];
		}
		// translate
		label = label.map((l) => __(l));

		if (group) {
			var $group = this.get_inner_group_button(__(group));
			if ($group.length) {
				$group.find(`.dropdown-item[data-label="${encodeURIComponent(label)}"]`).remove();
			}
			if ($group.find(".dropdown-item").length === 0) $group.remove();
		} else {
			this.inner_toolbar.find(`button[data-label="${encodeURIComponent(label)}"]`).remove();
		}
	}

	change_inner_button_type(label, group, type) {
		let btn;

		if (group) {
			var $group = this.get_inner_group_button(__(group));
			if ($group.length) {
				btn = $group.find(`.dropdown-item[data-label="${encodeURIComponent(label)}"]`);
			}
		} else {
			btn = this.inner_toolbar.find(`button[data-label="${encodeURIComponent(label)}"]`);
		}

		if (btn) {
			btn.removeClass().addClass(`btn btn-${type} ellipsis`);
		}
	}

	add_inner_message(message) {
		let $message = $(`<span class='inner-page-message text-muted small'>${message}</div>`);
		this.inner_toolbar.find(".inner-page-message").remove();
		this.inner_toolbar.removeClass("hide").prepend($message);

		return $message;
	}

	clear_inner_toolbar() {
		this.inner_toolbar.empty().addClass("hide");
	}

	clear_user_actions() {
		this.menu.find(".user-action").remove();
	}

	// page::title
	get_title_area() {
		return this.$title_area;
	}

	set_title(title, icon = null, strip = true, tab_title = "", tooltip_label = "") {
		if (!title) title = "";
		if (strip) {
			title = strip_html(title);
		}
		this.title = title;
		frappe.utils.set_title(tab_title || title);
		if (icon) {
			title = `${frappe.utils.icon(icon)} ${title}`;
		}
		let title_wrapper = this.$title_area.find(".title-text");
		title_wrapper.html(title);
		title_wrapper.attr("title", tooltip_label || this.title);

		if (tooltip_label) {
			title_wrapper.tooltip({ delay: { show: 600, hide: 100 }, trigger: "hover" });
		}
	}

	set_title_sub(txt) {
		// strip icon
		this.$sub_title_area.html(txt).toggleClass("hide", !!!txt);
	}

	get_main_icon(icon) {
		return this.$title_area
			.find(".title-icon")
			.html('<i class="' + icon + ' fa-fw"></i> ')
			.toggle(true);
	}

	add_help_button(txt) {
		//
	}

	add_button(label, click, opts) {
		if (!opts) opts = {};
		let button = $(`<button
			class="btn ${opts.btn_class || "btn-default"} ${opts.btn_size || "btn-sm"} ellipsis">
				${opts.icon ? frappe.utils.icon(opts.icon) : ""}
				${label}
		</button>`);
		// Add actions as menu item in Mobile View (similar to "add_custom_button" in forms.js)
		let menu_item = this.add_menu_item(label, click, false);
		menu_item.parent().addClass("hidden-xl");

		button.appendTo(this.custom_actions);
		button.on("click", click);
		this.custom_actions.removeClass("hide");

		return button;
	}

	add_custom_button_group(label, icon, parent) {
		let dropdown_label = `<span class="hidden-xs">
			<span class="custom-btn-group-label">${__(label)}</span>
			${frappe.utils.icon("select", "xs")}
		</span>`;

		if (icon) {
			dropdown_label = `<span class="hidden-xs">
				${frappe.utils.icon(icon)}
				<span class="custom-btn-group-label">${__(label)}</span>
				${frappe.utils.icon("select", "xs")}
			</span>
			<span class="visible-xs">
				${frappe.utils.icon(icon)}
			</span>`;
		}

		let custom_btn_group = $(`
			<div class="custom-btn-group">
				<button type="button" class="btn btn-default btn-sm ellipsis" data-toggle="dropdown" aria-expanded="false">
					${dropdown_label}
				</button>
				<ul class="dropdown-menu" role="menu"></ul>
			</div>
		`);

		if (!parent) parent = this.custom_actions;
		parent.removeClass("hide").append(custom_btn_group);

		return custom_btn_group.find(".dropdown-menu");
	}

	add_dropdown_button(parent, label, click, icon) {
		frappe.ui.toolbar.add_dropdown_button(parent, label, click, icon);
	}

	// page::form
	add_label(label) {
		this.show_form();
		return $("<label class='col-md-1 page-only-label'>" + label + " </label>").appendTo(
			this.page_form
		);
	}
	add_select(label, options) {
		var field = this.add_field({ label: label, fieldtype: "Select" });
		return field.$wrapper.find("select").empty().add_options(options);
	}
	add_data(label) {
		var field = this.add_field({ label: label, fieldtype: "Data" });
		return field.$wrapper.find("input").attr("placeholder", label);
	}
	add_date(label, date) {
		var field = this.add_field({ label: label, fieldtype: "Date", default: date });
		return field.$wrapper.find("input").attr("placeholder", label);
	}
	add_check(label) {
		return $("<div class='checkbox'><label><input type='checkbox'>" + label + "</label></div>")
			.appendTo(this.page_form)
			.find("input");
	}
	add_break() {
		// add further fields in the next line
		this.page_form.append('<div class="clearfix invisible-xs"></div>');
	}
	add_field(df, parent) {
		this.show_form();

		if (!df.placeholder) {
			df.placeholder = df.label;
		}

		df.input_class = "input-xs";

		var f = frappe.ui.form.make_control({
			df: df,
			parent: parent || this.page_form,
			only_input: df.fieldtype == "Check" ? false : true,
		});
		f.refresh();
		$(f.wrapper)
			.addClass("col-md-2")
			.attr("title", __(df.label, null, df.parent))
			.tooltip({
				delay: { show: 600, hide: 100 },
				trigger: "hover",
			});

		// html fields in toolbar are only for display
		if (df.fieldtype == "HTML") {
			return;
		}

		// hidden fields dont have $input
		if (!f.$input) f.make_input();

		f.$input.attr("placeholder", __(df.label, null, df.parent));

		if (df.fieldtype === "Check") {
			$(f.wrapper).find(":first-child").removeClass("col-md-offset-4 col-md-8");
		}

		if (df.fieldtype == "Button") {
			$(f.wrapper).find(".page-control-label").html("&nbsp;");
			f.$input.addClass("btn-xs").css({ width: "100%", "margin-top": "-1px" });
		}

		if (df["default"]) f.set_input(df["default"]);
		this.fields_dict[df.fieldname || df.label] = f;
		return f;
	}
	clear_fields() {
		this.page_form.empty();
	}
	show_form() {
		this.page_form.removeClass("hide");
	}
	hide_form() {
		this.page_form.addClass("hide");
	}
	get_form_values() {
		var values = {};
		for (let fieldname in this.fields_dict) {
			let field = this.fields_dict[fieldname];
			values[fieldname] = field.get_value();
		}
		return values;
	}
	add_view(name, html) {
		let element = html;
		if (typeof html === "string") {
			element = $(html);
		}
		this.views[name] = element.appendTo($(this.wrapper).find(".page-content"));
		if (!this.current_view) {
			this.current_view = this.views[name];
		} else {
			this.views[name].toggle(false);
		}
		return this.views[name];
	}
	set_view(name) {
		if (this.current_view_name === name) return;
		this.current_view && this.current_view.toggle(false);
		this.current_view = this.views[name];

		this.previous_view_name = this.current_view_name;
		this.current_view_name = name;

		this.views[name].toggle(true);

		this.wrapper.trigger("view-change");
	}
};
