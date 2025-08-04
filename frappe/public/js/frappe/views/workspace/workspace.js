import EditorJS from "@editorjs/editorjs";
import Undo from "editorjs-undo";

frappe.standard_pages["Workspaces"] = function () {
	var wrapper = frappe.container.add_page("Workspaces");

	frappe.ui.make_app_page({
		parent: wrapper,
		name: "Workspaces",
		title: __("Workspace"),
	});

	frappe.workspace = new frappe.views.Workspace(wrapper);
	$(wrapper).bind("show", function () {
		frappe.workspace.show();
	});
};

frappe.views.Workspace = class Workspace {
	constructor(wrapper) {
		this.wrapper = $(wrapper);
		this.page = wrapper.page;
		this.blocks = frappe.workspace_block.blocks;
		this.is_read_only = true;
		this.pages = {};
		this.sorted_public_items = [];
		this.sorted_private_items = [];
		this.current_page = {};
		this.sidebar_items = {
			public: {},
			private: {},
		};
		// Check if persistent sidebar is enabled (default: enabled) - if so, hide Personal section
		const persistentSidebar = frappe.boot.desk_settings?.persistent_sidebar !== 0;
		
		this.sidebar_categories = persistentSidebar 
			? [{ id: "Public", label: __("Navigation", null, "Workspace Category") }]
			: [
				{ id: "Personal", label: __("Personal", null, "Workspace Category") },
				{ id: "Public", label: __("Navigation", null, "Workspace Category") },
			];
		this.indicator_colors = [
			"green",
			"cyan",
			"blue",
			"orange",
			"yellow",
			"gray",
			"grey",
			"red",
			"pink",
			"darkgrey",
			"purple",
			"light-blue",
		];

		this.prepare_container();
		this.setup_pages();
		this.register_awesomebar_shortcut();
		
		// Safety mechanism: ensure sidebar is visible after a reasonable timeout
		this.setupSidebarVisibilityCheck();
	}

	prepare_container() {
		// Use global sidebar instead of page sidebar
		const globalSidebar = $("#left-sidebar .layout-side-section-content");
		
		if (globalSidebar.length) {
			// Check if persistent sidebar is enabled
			const persistentSidebar = frappe.boot.desk_settings?.persistent_sidebar !== 0;
			
			// Ensure global sidebar has proper classes for workspace editing
			globalSidebar.addClass("layout-side-section");
			// Clear any existing edit classes first
			globalSidebar.removeClass("show-control");
			
			// Check if we already have a preserved desk sidebar
			const existingPreservedSidebar = globalSidebar.find('.desk-sidebar[data-preserved="true"]').first();
			const existingDeskSidebar = globalSidebar.find('.desk-sidebar').first();
			
			if (existingPreservedSidebar.length > 0) {
				// Use existing preserved navigation sidebar
				this.sidebar = existingPreservedSidebar;
			} else if (existingDeskSidebar.length > 0 && persistentSidebar) {
				// Mark existing sidebar as preserved and use it
				existingDeskSidebar.attr('data-preserved', 'true');
				// Remove PERSONAL sections from existing sidebar
				existingDeskSidebar.find('[data-title="Personal"]').remove();
				existingDeskSidebar.find('.standard-sidebar-section').each(function() {
					const title = $(this).attr('data-title');
					if (title && title !== 'Public') {
						$(this).remove();
					}
				});
				this.sidebar = existingDeskSidebar;
			} else {
				// Create new desk-sidebar only if none exists
				// Remove any existing desk-sidebar to prevent duplicates
				globalSidebar.find('.desk-sidebar').remove();
				
				// Add the desk-sidebar directly to global sidebar
				let desk_sidebar = $(`<div class="desk-sidebar list-unstyled sidebar-menu"></div>`);
				if (persistentSidebar) {
					desk_sidebar.attr('data-preserved', 'true');
				}
				globalSidebar.prepend(desk_sidebar);
				this.sidebar = desk_sidebar;
			}
			
			// IMPORTANT: Immediately mark workspace content as preserved to prevent page.js from clearing it
			if (this.sidebar && this.sidebar.length) {
				this.sidebar.attr('data-preserved', 'true');
				// Add a marker to identify this as workspace content
				this.sidebar.attr('data-workspace-sidebar', 'true');
			}
		} else {
			// Fallback to original method
			this.sidebar = this.page.sidebar;
		}
		this.body = this.wrapper.find(".layout-main-section");
		this.prepare_new_and_edit();
	}

	async setup_pages(reload) {
		!this.discard && this.create_page_skeleton();
		!this.discard && this.create_sidebar_skeleton();
		
		try {
			this.sidebar_pages = !this.discard ? await this.get_pages() : this.sidebar_pages;
			this.cached_pages = $.extend(true, {}, this.sidebar_pages);
			this.all_pages = this.sidebar_pages.pages;
			this.has_access = this.sidebar_pages.has_access;
			this.has_create_access = this.sidebar_pages.has_create_access;

			this.all_pages.forEach((page) => {
				page.is_editable = !page.public || this.has_access;
			});

			this.public_pages = this.all_pages.filter((page) => page.public);
			this.private_pages = this.all_pages.filter((page) => !page.public);

			if (this.all_pages) {
				frappe.workspaces = {};
				for (let page of this.all_pages) {
					frappe.workspaces[frappe.router.slug(page.name)] = {
						title: page.title,
						public: page.public,
					};
				}
				this.make_sidebar();
				reload && this.show();
			}
		} catch (error) {
			console.error('Error loading workspace pages:', error);
			// Always ensure sidebar is shown even if there's an error
			this.remove_sidebar_skeleton();
		}
	}

	prepare_new_and_edit() {
		this.$page = $(`
		<div class="editor-js-container"></div>
		<div class="workspace-footer">
			<button data-label="New" class="btn btn-default ellipsis btn-new-workspace">
				<svg class="es-icon es-line icon-xs" style="" aria-hidden="true">
					<use class="" href="#es-line-add"></use>
				</svg>
				<span class="hidden-xs" data-label="New">${__("New")}</span>
			</button>
			<button class="btn btn-default btn-sm mr-2 btn-edit-workspace" data-label="Edit">
				<svg class="es-icon es-line  icon-xs" style="" aria-hidden="true">
					<use class="" href="#es-line-edit"></use>
				</svg>
				<span class="hidden-xs" data-label="Edit">${__("Edit")}</span>
			</button>
		</div>
	`).appendTo(this.body);

		this.body.find(".btn-new-workspace").on("click", () => {
			this.initialize_new_page(true);
		});

		this.body.find(".btn-edit-workspace").on("click", async () => {
			if (!this.editor || !this.editor.readOnly) return;
			this.is_read_only = false;
			this.toggle_hidden_workspaces(true);
			await this.editor.readOnly.toggle();
			this.editor.isReady.then(() => {
				this.body.addClass("edit-mode");
				this.initialize_editorjs_undo();
				this.setup_customization_buttons(this._page);
				this.show_sidebar_actions();
				this.make_blocks_sortable();
			});
		});
	}

	get_pages() {
		return frappe.xcall("frappe.desk.desktop.get_workspace_sidebar_items");
	}

	sidebar_item_container(item) {
		item.indicator_color =
			item.indicator_color || this.indicator_colors[Math.floor(Math.random() * 12)];

		return $(`
			<div
				class="sidebar-item-container ${item.is_editable ? "is-draggable" : ""}"
				item-parent="${item.parent_page}"
				item-name="${item.title}"
				item-public="${item.public || 0}"
				item-is-hidden="${item.is_hidden || 0}"
			>
				<div class="desk-sidebar-item standard-sidebar-item ${item.selected ? "selected" : ""}">
					<a
						href="/app/${
							item.public
								? frappe.router.slug(item.title)
								: "private/" + frappe.router.slug(item.title)
						}"
						class="item-anchor ${item.is_editable ? "" : "block-click"}" title="${__(item.title)}"
					>
						<span class="sidebar-item-icon" item-icon=${item.icon || "folder-normal"}>
							${
								item.public
									? frappe.utils.icon(item.icon || "folder-normal", "md")
									: `<span class="indicator ${item.indicator_color}"></span>`
							}
						</span>
						<span class="sidebar-item-label">${__(item.title)}<span>
					</a>
					<div class="sidebar-item-control"></div>
				</div>
				<div class="sidebar-child-item nested-container"></div>
			</div>
		`);
	}

	make_sidebar() {
		try {
			// Ensure sidebar is always marked as preserved
			if (this.sidebar && this.sidebar.length) {
				this.sidebar.attr('data-preserved', 'true');
				this.sidebar.attr('data-workspace-sidebar', 'true');
			}
			
			if (this.sidebar && this.sidebar.find(".standard-sidebar-section")[0]) {
				this.sidebar.find(".standard-sidebar-section").remove();
			}

			this.sidebar_categories.forEach((category) => {
				let root_pages = this.public_pages.filter(
					(page) => page.parent_page == "" || page.parent_page == null
				);
				if (category.id != "Public") {
					root_pages = this.private_pages.filter(
						(page) => page.parent_page == "" || page.parent_page == null
					);
				}
				root_pages = root_pages.uniqBy((d) => d.title);
				this.build_sidebar_section(category, root_pages);
			});

			// Scroll sidebar to selected page if it is not in viewport.
			this.sidebar.find(".selected").length &&
				!frappe.dom.is_element_in_viewport(this.sidebar.find(".selected")) &&
				this.sidebar.find(".selected")[0].scrollIntoView();
		} catch (error) {
			console.error('Error building sidebar:', error);
		} finally {
			// Always remove the skeleton and show the sidebar, even if there's an error
			this.remove_sidebar_skeleton();
			
			// Final safety check: ensure sidebar is preserved and visible
			if (this.sidebar && this.sidebar.length) {
				this.sidebar.attr('data-preserved', 'true');
				this.sidebar.removeClass('hidden').css('display', '');
			}
		}
	}

	build_sidebar_section(category, root_pages) {
		let sidebar_section = $(
			`<div class="standard-sidebar-section nested-container" data-title="${category.id}"></div>`
		);

		let $title = $(`<div class="btn-reset standard-sidebar-label">
			<span>${frappe.utils.icon("es-line-menu", "xs")}</span>
			<span class="section-title">${category.label}<span>
		</div>`).appendTo(sidebar_section);
		$title.attr({
			"aria-label": category.label,
		});
		this.prepare_sidebar(root_pages, sidebar_section, this.sidebar);

		// Remove toggle functionality - section is always expanded
		// No click handler needed

		if (Object.keys(root_pages).length === 0) {
			sidebar_section.addClass("hidden");
		}

		$(".item-anchor").on("click", () => {
			$(".list-sidebar.hidden-xs.hidden-sm").removeClass("opened");
			$(".close-sidebar").css("display", "none");
			$("body").css("overflow", "auto");
		});

		if (
			sidebar_section.find(".sidebar-item-container").length &&
			sidebar_section.find("> [item-is-hidden='0']").length == 0
		) {
			sidebar_section.addClass("hidden show-in-edit-mode");
		}
	}

	prepare_sidebar(items, child_container, item_container) {
		items.forEach((item) => this.append_item(item, child_container));
		child_container.appendTo(item_container);
	}

	append_item(item, container) {
		let is_current_page =
			frappe.router.slug(item.title) == frappe.router.slug(this.get_page_to_show().name) &&
			item.public == this.get_page_to_show().public;
		item.selected = is_current_page;
		if (is_current_page) {
			this.current_page = { name: item.title, public: item.public };
		}

		let $item_container = this.sidebar_item_container(item);
		let sidebar_control = $item_container.find(".sidebar-item-control");

		this.add_sidebar_actions(item, sidebar_control);
		let pages = item.public ? this.public_pages : this.private_pages;

		let child_items = pages.filter((page) => page.parent_page == item.title);
		if (child_items.length > 0) {
			let child_container = $item_container.find(".sidebar-child-item");
			child_container.addClass("hidden");
			this.prepare_sidebar(child_items, child_container, $item_container);
		}

		$item_container.appendTo(container);
		this.sidebar_items[item.public ? "public" : "private"][item.title] = $item_container;

		if ($item_container.parent().hasClass("hidden") && is_current_page) {
			$item_container.parent().toggleClass("hidden");
		}

		this.add_drop_icon(item, sidebar_control, $item_container);

		if (child_items.length > 0) {
			$item_container.find(".drop-icon").first().addClass("show-in-edit-mode");
		}
	}

	add_drop_icon(item, sidebar_control, item_container) {
		let drop_icon = "es-line-down";
		if (item_container.find(`[item-name="${this.current_page.name}"]`).length) {
			drop_icon = "small-up";
		}

		let $child_item_section = item_container.find(".sidebar-child-item");
		let $drop_icon = $(`<button class="btn-reset drop-icon hidden">`)
			.html(frappe.utils.icon(drop_icon, "sm"))
			.appendTo(sidebar_control);
		let pages = item.public ? this.public_pages : this.private_pages;
		if (
			pages.some(
				(e) => e.parent_page == item.title && (e.is_hidden == 0 || !this.is_read_only)
			)
		) {
			$drop_icon.removeClass("hidden");
		}
		$drop_icon.on("click", () => {
			let icon =
				$drop_icon.find("use").attr("href") === "#es-line-down"
					? "#es-line-up"
					: "#es-line-down";
			$drop_icon.find("use").attr("href", icon);
			$child_item_section.toggleClass("hidden");
		});
	}

	show() {
		if (!this.all_pages) {
			// pages not yet loaded, call again after a bit
			setTimeout(() => this.show(), 100);
			return;
		}

		let page = this.get_page_to_show();

		if (!frappe.router.current_route[0]) {
			frappe.route_flags.replace_route = true;
			frappe.set_route(frappe.router.slug(page.public ? page.name : "private/" + page.name));
			return;
		}

		this.page.set_title(__(page.name));
		this.update_selected_sidebar(this.current_page, false); //remove selected from old page
		this.update_selected_sidebar(page, true); //add selected on new page
		this.show_page(page);
	}

	update_selected_sidebar(page, add) {
		let section = page.public ? "public" : "private";
		if (
			this.sidebar &&
			this.sidebar_items[section] &&
			this.sidebar_items[section][page.name]
		) {
			let $sidebar = this.sidebar_items[section][page.name];
			let pages = page.public ? this.public_pages : this.private_pages;
			let sidebar_page = pages.find((p) => p.title == page.name);

			if (add) {
				$sidebar[0].firstElementChild.classList.add("selected");
				if (sidebar_page) sidebar_page.selected = true;

				// open child sidebar section if closed
				$sidebar.parent().hasClass("sidebar-child-item") &&
					$sidebar.parent().hasClass("hidden") &&
					$sidebar.parent().removeClass("hidden");

				this.current_page = { name: page.name, public: page.public };
				localStorage.current_page = page.name;
				localStorage.is_current_page_public = page.public;
			} else {
				$sidebar[0].firstElementChild.classList.remove("selected");
				if (sidebar_page) sidebar_page.selected = false;
			}
		}
	}

	get_data(page) {
		return frappe
			.call("frappe.desk.desktop.get_desktop_page", {
				page: page,
			})
			.then((data) => {
				this.page_data = data.message;

				// caching page data
				this.pages[page.name] && delete this.pages[page.name];
				this.pages[page.name] = data.message;

				if (!this.page_data || Object.keys(this.page_data).length === 0) return;
				if (this.page_data.charts && this.page_data.charts.items.length === 0) return;

				return frappe.dashboard_utils.get_dashboard_settings().then((settings) => {
					if (settings) {
						let chart_config = settings.chart_config
							? JSON.parse(settings.chart_config)
							: {};
						this.page_data.charts.items.map((chart) => {
							chart.chart_settings = chart_config[chart.chart_name] || {};
						});
						this.pages[page.name] = this.page_data;
					}
				});
			});
	}

	get_page_to_show() {
		let default_page;

		if (frappe.boot.user.default_workspace) {
			default_page = {
				name: frappe.boot.user.default_workspace.title,
				public: frappe.boot.user.default_workspace.public,
			};
		} else if (
			localStorage.current_page &&
			this.all_pages.filter((page) => page.title == localStorage.current_page).length != 0
		) {
			default_page = {
				name: localStorage.current_page,
				public: localStorage.is_current_page_public != "false",
			};
		} else if (Object.keys(this.all_pages).length !== 0) {
			default_page = { name: this.all_pages[0].title, public: this.all_pages[0].public };
		} else {
			default_page = { name: "Build", public: true };
		}

		const route = frappe.get_route();
		const page = (route[1] == "private" ? route[2] : route[1]) || default_page.name;
		const is_public = route[1] ? route[1] != "private" : default_page.public;
		return { name: page, public: is_public };
	}

	async show_page(page) {
		if (!this.body.find("#editorjs")[0]) {
			$(`
				<div id="editorjs" class="desk-page page-main-content"></div>
			`).appendTo(this.body.find(".editor-js-container"));
		}

		if (this.all_pages.length) {
			this.create_page_skeleton();

			let pages =
				page.public && this.public_pages.length ? this.public_pages : this.private_pages;
			let current_page = pages.filter((p) => p.title == page.name)[0];
			this._page = current_page;
			this.content = current_page && JSON.parse(current_page.content);

			this.content && this.add_custom_cards_in_content();

			$(".item-anchor").addClass("disable-click");

			if (this.pages && this.pages[current_page.name]) {
				this.page_data = this.pages[current_page.name];
			} else {
				await frappe.after_ajax(() => this.get_data(current_page));
			}

			this.setup_actions(page);

			this.prepare_editorjs();
			$(".item-anchor").removeClass("disable-click");

			this.remove_page_skeleton();
		}
	}

	add_custom_cards_in_content() {
		let index = -1;
		this.content.find((item, i) => {
			if (item.type == "card") index = i;
		});
		if (index !== -1) {
			this.content.splice(index + 1, 0, {
				type: "card",
				data: { card_name: "Custom Documents", col: 4 },
			});
			this.content.splice(index + 2, 0, {
				type: "card",
				data: { card_name: "Custom Reports", col: 4 },
			});
		}
	}

	prepare_editorjs() {
		if (this.editor) {
			this.editor.isReady.then(() => {
				this.editor.configuration.tools.chart.config.page_data = this.page_data;
				this.editor.configuration.tools.shortcut.config.page_data = this.page_data;
				this.editor.configuration.tools.card.config.page_data = this.page_data;
				this.editor.configuration.tools.onboarding.config.page_data = this.page_data;
				this.editor.configuration.tools.quick_list.config.page_data = this.page_data;
				this.editor.configuration.tools.number_card.config.page_data = this.page_data;
				this.editor.configuration.tools.custom_block.config.page_data = this.page_data;
				this.editor.render({ blocks: this.content || [] });
			});
		} else {
			this.initialize_editorjs(this.content);
		}
	}

	setup_actions(page) {
		let pages = page.public ? this.public_pages : this.private_pages;
		let current_page = pages.filter((p) => p.title == page.name)[0];

		if (!this.is_read_only) {
			this.setup_customization_buttons(current_page);
			return;
		}

		this.clear_page_actions();
		this.hide_sidebar_actions(); // Ensure sidebar is not in edit mode when switching pages
		
		if (current_page.is_editable) {
			this.body.find(".btn-edit-workspace").removeClass("hide");
		} else {
			this.body.find(".btn-edit-workspace").addClass("hide");
		}

		// need to add option for icons in inner buttons as well
		if (this.has_create_access) {
			this.body.find(".btn-new-workspace").removeClass("hide");
		} else {
			this.body.find(".btn-new-workspace").addClass("hide");
		}
	}

	initialize_editorjs_undo() {
		this.undo = new Undo({ editor: this.editor });
		this.undo.initialize({ blocks: this.content || [] });
		this.undo.readOnly = false;
	}

	clear_page_actions() {
		this.page.clear_primary_action();
		this.page.clear_secondary_action();
		this.page.clear_inner_toolbar();
	}

	setup_customization_buttons(page) {
		this.clear_page_actions();

		page.is_editable &&
			this.page.set_primary_action(
				__("Save"),
				() => {
					this.clear_page_actions();
					this.body.removeClass("edit-mode");
					this.hide_sidebar_actions(); // Clear editing controls
					this.save_page(page).then((saved) => {
						if (!saved) return;
						this.undo.readOnly = true;
						this.editor.readOnly.toggle();
						this.is_read_only = true;
					});
				},
				null,
				__("Saving")
			);

		this.page.set_secondary_action(__("Discard"), async () => {
			this.body.removeClass("edit-mode");
			this.discard = true;
			this.clear_page_actions();
			this.hide_sidebar_actions(); // Clear editing controls
			await this.editor.readOnly.toggle();
			this.is_read_only = true;
			this.sidebar_pages = this.cached_pages;
			this.reload();
			frappe.show_alert({ message: __("Customizations Discarded"), indicator: "info" });
		});

		if (page.name && this.has_access) {
			this.page.add_inner_button(__("Settings"), () => {
				frappe.set_route(`workspace/${page.name}`);
			});
		}
	}

	toggle_hidden_workspaces(show) {
		// Handle both global sidebar and fallback cases
		if ($("#left-sidebar .layout-side-section-content .desk-sidebar").length) {
			$("#left-sidebar .layout-side-section-content .desk-sidebar").toggleClass("show-hidden-workspaces", show);
		} else {
			$(".desk-sidebar").toggleClass("show-hidden-workspaces", show);
		}
	}

	show_sidebar_actions() {
		this.sidebar.find(".standard-sidebar-section").addClass("show-control");
		this.make_sidebar_sortable();
	}

	hide_sidebar_actions() {
		this.sidebar.find(".standard-sidebar-section").removeClass("show-control");
		// Also ensure hidden workspaces are hidden
		this.toggle_hidden_workspaces(false);
	}

	add_sidebar_actions(item, sidebar_control, is_new) {
		if (!item.is_editable) {
			sidebar_control.parent().click(() => {
				!this.is_read_only &&
					frappe.show_alert(
						{
							message: __("Only Workspace Manager can sort or edit this page"),
							indicator: "info",
						},
						5
					);
			});

			frappe.utils.add_custom_button(
				frappe.utils.icon("es-line-duplicate", "sm"),
				() => this.duplicate_page(item),
				"duplicate-page",
				__("Duplicate Workspace"),
				null,
				sidebar_control
			);
		} else if (item.is_hidden) {
			frappe.utils.add_custom_button(
				frappe.utils.icon("es-line-preview", "sm"),
				(e) => this.unhide_workspace(item, e),
				"unhide-workspace-btn",
				__("Unhide Workspace"),
				null,
				sidebar_control
			);
		} else {
			frappe.utils.add_custom_button(
				frappe.utils.icon("es-line-drag", "xs"),
				null,
				"drag-handle",
				__("Drag"),
				null,
				sidebar_control
			);

			!is_new && this.add_settings_button(item, sidebar_control);
		}
	}

	get_parent_pages(page) {
		this.public_parent_pages = [
			"",
			...this.public_pages.filter((p) => !p.parent_page).map((p) => p.title),
		];
		this.private_parent_pages = [
			"",
			...this.private_pages.filter((p) => !p.parent_page).map((p) => p.title),
		];

		if (page) {
			return page.public ? this.public_parent_pages : this.private_parent_pages;
		}
	}

	edit_page(item) {
		var me = this;
		let old_item = item;
		let parent_pages = this.get_parent_pages(item);
		let idx = parent_pages.findIndex((x) => x == item.title);
		if (idx !== -1) parent_pages.splice(idx, 1);
		const d = new frappe.ui.Dialog({
			title: __("Update Details"),
			fields: [
				{
					label: __("Title"),
					fieldtype: "Data",
					fieldname: "title",
					reqd: 1,
					default: item.title,
				},
				{
					label: __("Parent"),
					fieldtype: "Select",
					fieldname: "parent",
					options: parent_pages,
					default: item.parent_page,
				},
				{
					label: __("Public"),
					fieldtype: "Check",
					fieldname: "is_public",
					depends_on: `eval:${this.has_access}`,
					default: item.public,
					onchange: function () {
						d.set_df_property(
							"parent",
							"options",
							this.get_value() ? me.public_parent_pages : me.private_parent_pages
						);
						d.set_df_property("icon", "hidden", this.get_value() ? 0 : 1);
						d.set_df_property("indicator_color", "hidden", this.get_value() ? 1 : 0);
					},
				},
				{
					fieldtype: "Column Break",
				},
				{
					label: __("Icon"),
					fieldtype: "Icon",
					fieldname: "icon",
					default: item.public && item.icon,
					hidden: !item.public,
				},
				{
					label: __("Indicator color"),
					fieldtype: "Select",
					fieldname: "indicator_color",
					options: this.indicator_colors,
					default: !item.public && item.indicator_color,
					hidden: item.public,
				},
			],
			primary_action_label: __("Update"),
			primary_action: (values) => {
				values.title = strip_html(values.title);
				let is_title_changed = values.title != old_item.title;
				let is_section_changed = Boolean(values.is_public) != Boolean(old_item.public);
				if (
					(is_title_changed || is_section_changed) &&
					!this.validate_page(values, old_item)
				)
					return;
				d.hide();

				frappe.call({
					method: "frappe.desk.doctype.workspace.workspace.update_page",
					args: {
						name: old_item.name,
						title: values.title,
						icon: values.icon || "",
						indicator_color: values.indicator_color || "",
						parent: values.parent || "",
						public: values.is_public || 0,
					},
					callback: function (res) {
						if (res.message) {
							let message = __("Workspace {0} Edited Successfully", [
								old_item.title.bold(),
							]);
							frappe.show_alert({ message: message, indicator: "green" });
						}
					},
				});

				this.update_sidebar(old_item, values);

				if (this.make_page_selected) {
					let pre_url = values.is_public ? "" : "private/";
					let route = pre_url + frappe.router.slug(values.title);
					frappe.set_route(route);

					this.make_page_selected = false;
				}

				this.make_sidebar();
				this.show_sidebar_actions();
			},
		});
		d.show();
	}

	update_sidebar(old_item, new_item) {
		let is_section_changed = old_item.public != (new_item.is_public || 0);
		let is_title_changed = old_item.title != new_item.title;
		let new_updated_item = { ...old_item };

		let pages = old_item.public ? this.public_pages : this.private_pages;

		let child_items = pages.filter((page) => page.parent_page == old_item.title);

		this.make_page_selected = old_item.selected;

		new_updated_item.title = new_item.title;
		new_updated_item.icon = new_item.icon;
		new_updated_item.indicator_color = new_item.indicator_color;
		new_updated_item.parent_page = new_item.parent || "";
		new_updated_item.public = new_item.is_public;

		if (is_title_changed || is_section_changed) {
			if (new_item.is_public) {
				new_updated_item.name = new_item.title;
				new_updated_item.label = new_item.title;
				new_updated_item.for_user = "";
			} else {
				let user = frappe.session.user;
				new_updated_item.name = `${new_item.title}-${user}`;
				new_updated_item.label = `${new_item.title}-${user}`;
				new_updated_item.for_user = user;
			}
		}
		this.update_cached_values(old_item, new_updated_item);

		if (child_items.length) {
			child_items.forEach((child) => {
				child.parent_page = new_item.title;
				is_section_changed && this.update_child_sidebar(child, new_item);
			});
		}
	}

	update_child_sidebar(child, new_item) {
		let old_child = { ...child };
		this.make_page_selected = child.selected;

		child.public = new_item.is_public;
		if (new_item.is_public) {
			child.name = child.title;
			child.label = child.title;
			child.for_user = "";
		} else {
			let user = frappe.session.user;
			child.name = `${child.title}-${user}`;
			child.label = `${child.title}-${user}`;
			child.for_user = user;
		}

		this.update_cached_values(old_child, child);
	}

	update_cached_values(old_item, new_item, duplicate, new_page) {
		let [from_pages, to_pages] = old_item.public
			? [this.public_pages, this.private_pages]
			: [this.private_pages, this.public_pages];

		let old_item_index = from_pages.findIndex((page) => page.title == old_item.title);
		duplicate && old_item_index++;

		// update frappe.workspaces
		if (frappe.workspaces[frappe.router.slug(old_item.name)] || new_page) {
			!duplicate && delete frappe.workspaces[frappe.router.slug(old_item.name)];
			if (new_item) {
				frappe.workspaces[frappe.router.slug(new_item.name)] = { title: new_item.title };
			}
		}

		// update page block data
		if ((this.pages && this.pages[old_item.name]) || new_page) {
			if (new_item) {
				this.pages[new_item.name] = this.pages[old_item.name] || {};
			}
			!duplicate && delete this.pages[old_item.name];
		}

		// update public and private pages
		if (new_item) {
			let is_section_changed =
				old_item.public != (new_item.is_public || new_item.public || 0);

			if (is_section_changed) {
				!duplicate && from_pages.splice(old_item_index, 1);
				to_pages.push(new_item);
			} else if (new_page) {
				from_pages.push(new_item);
			} else {
				from_pages.splice(old_item_index, duplicate ? 0 : 1, new_item);
			}
		} else {
			from_pages.splice(old_item_index, 1);
		}

		this.sidebar_pages.pages = [...this.public_pages, ...this.private_pages];
		this.cached_pages = this.sidebar_pages;
	}

	add_settings_button(item, sidebar_control) {
		this.dropdown_list = [
			{
				label: __("Edit"),
				title: __("Edit Workspace"),
				icon: frappe.utils.icon("es-line-edit", "sm"),
				action: () => this.edit_page(item),
			},
			{
				label: __("Duplicate"),
				title: __("Duplicate Workspace"),
				icon: frappe.utils.icon("es-line-duplicate", "sm"),
				action: () => this.duplicate_page(item),
			},
			{
				label: __("Hide"),
				title: __("Hide Workspace"),
				icon: frappe.utils.icon("es-line-hide", "sm"),
				action: (e) => this.hide_workspace(item, e),
			},
		];

		if (this.is_item_deletable(item)) {
			this.dropdown_list.push({
				label: __("Delete"),
				title: __("Delete Workspace"),
				icon: frappe.utils.icon("delete-active", "sm"),
				action: () => this.delete_page(item),
			});
		}

		let $button = $(`
			<div class="btn btn-xs setting-btn dropdown-btn" title="${__("Setting")}">
				${frappe.utils.icon("es-line-dot-horizontal", "xs")}
			</div>
			<div class="dropdown-list hidden"></div>
		`);

		let dropdown_item = function (label, title, icon, action) {
			let html = $(`
				<div class="dropdown-item" title="${title}">
					<span class="dropdown-item-icon">${icon}</span>
					<span class="dropdown-item-label">${label}</span>
				</div>
			`);

			html.click((event) => {
				event.stopPropagation();
				action && action(event);
			});

			return html;
		};

		$button.filter(".dropdown-btn").click((event) => {
			event.stopPropagation();
			if ($button.filter(".dropdown-list.hidden").length) {
				$(".dropdown-list:not(.hidden)").addClass("hidden");
			}
			$button.filter(".dropdown-list").toggleClass("hidden");
		});

		sidebar_control.append($button);

		this.dropdown_list.forEach((i) => {
			$button
				.filter(".dropdown-list")
				.append(dropdown_item(i.label, i.title, i.icon, i.action));
		});
	}

	is_item_deletable(item) {
		// if item is private
		// if item is public but doesn't have module set
		// if item is public and has module set but developer mode is on
		// then item is deletable
		if (
			!item.public ||
			(item.public && (!item.module || (item.module && frappe.boot.developer_mode)))
		)
			return true;
		return false;
	}

	delete_page(page) {
		frappe.confirm(
			__("Are you sure you want to delete page {0}?", [page.title.bold()]),
			() => {
				frappe.call({
					method: "frappe.desk.doctype.workspace.workspace.delete_page",
					args: { page: page },
					callback: function (res) {
						if (res.message) {
							let page = res.message;
							let message = __("Workspace {0} Deleted Successfully", [
								page.title.bold(),
							]);
							frappe.show_alert({ message: message, indicator: "green" });
						}
					},
				});

				this.page.clear_primary_action();
				this.update_cached_values(page);

				if (
					this.current_page.name == page.title &&
					this.current_page.public == page.public
				) {
					frappe.set_route("/");
				}

				this.make_sidebar();
				this.show_sidebar_actions();
			}
		);
	}

	duplicate_page(page) {
		var me = this;
		let new_page = { ...page };
		if (!this.has_access && new_page.public) {
			new_page.public = 0;
		}
		let parent_pages = this.get_parent_pages({ public: new_page.public });
		const d = new frappe.ui.Dialog({
			title: __("Create Duplicate"),
			fields: [
				{
					label: __("Title"),
					fieldtype: "Data",
					fieldname: "title",
					reqd: 1,
				},
				{
					label: __("Parent"),
					fieldtype: "Select",
					fieldname: "parent",
					options: parent_pages,
					default: new_page.parent_page,
				},
				{
					label: __("Public"),
					fieldtype: "Check",
					fieldname: "is_public",
					depends_on: `eval:${this.has_access}`,
					default: new_page.public,
					onchange: function () {
						d.set_df_property(
							"parent",
							"options",
							this.get_value() ? me.public_parent_pages : me.private_parent_pages
						);
						d.set_df_property("icon", "hidden", this.get_value() ? 0 : 1);
						d.set_df_property("indicator_color", "hidden", this.get_value() ? 1 : 0);
					},
				},
				{
					fieldtype: "Column Break",
				},
				{
					label: __("Icon"),
					fieldtype: "Icon",
					fieldname: "icon",
					default: new_page.public && new_page.icon,
					hidden: !new_page.public,
				},
				{
					label: __("Indicator color"),
					fieldtype: "Select",
					fieldname: "indicator_color",
					options: this.indicator_colors,
					hidden: new_page.public,
					default: !new_page.public && new_page.indicator_color,
				},
			],
			primary_action_label: __("Duplicate"),
			primary_action: (values) => {
				if (!this.validate_page(values)) return;
				d.hide();
				frappe.call({
					method: "frappe.desk.doctype.workspace.workspace.duplicate_page",
					args: {
						page_name: page.name,
						new_page: values,
					},
					callback: function (res) {
						if (res.message) {
							let new_page = res.message;
							let message = __(
								"Duplicate of {0} named as {1} is created successfully",
								[page.title.bold(), new_page.title.bold()]
							);
							frappe.show_alert({ message: message, indicator: "green" });
						}
					},
				});

				new_page.title = values.title;
				new_page.public = values.is_public || 0;
				new_page.name = values.title + (new_page.public ? "" : "-" + frappe.session.user);
				new_page.label = new_page.name;
				new_page.icon = values.icon;
				new_page.indicator_color = values.indicator_color;
				new_page.parent_page = values.parent || "";
				new_page.for_user = new_page.public ? "" : frappe.session.user;
				new_page.is_editable = !new_page.public;
				new_page.selected = true;

				this.update_cached_values(page, new_page, true);

				let pre_url = values.is_public ? "" : "private/";
				let route = pre_url + frappe.router.slug(values.title);
				frappe.set_route(route);

				me.make_sidebar();
				me.show_sidebar_actions();
			},
		});
		d.show();
	}

	hide_unhide_workspace(page, event, hide) {
		page.is_hidden = hide;

		let sidebar_control = event.target.closest(".sidebar-item-control");
		let sidebar_item_container = sidebar_control.closest(".sidebar-item-container");
		$(sidebar_item_container).attr("item-is-hidden", hide);

		$(sidebar_control).empty();
		this.add_sidebar_actions(page, $(sidebar_control));

		this.add_drop_icon(page, $(sidebar_control), $(sidebar_item_container));

		let cached_page = this.cached_pages.pages.findIndex((p) => p.name === page.name);
		if (cached_page !== -1) {
			this.cached_pages.pages[cached_page].is_hidden = hide;
		}

		let method = hide ? "hide_page" : "unhide_page";
		frappe.call({
			method: "frappe.desk.doctype.workspace.workspace." + method,
			args: {
				page_name: page.name,
			},
			callback: (r) => {
				if (!r.message) return;

				let message = hide ? "{0} is hidden successfully" : "{0} is unhidden successfully";
				message = __(message, [page.title.bold()]);
				frappe.show_alert({ message: message, indicator: "green" });
			},
		});
	}

	hide_workspace(page, event) {
		this.hide_unhide_workspace(page, event, 1);
	}

	unhide_workspace(page, event) {
		this.hide_unhide_workspace(page, event, 0);
	}

	make_sidebar_sortable() {
		let me = this;
		$(".nested-container").each(function () {
			new Sortable(this, {
				handle: ".drag-handle",
				draggable: ".sidebar-item-container.is-draggable",
				group: "nested",
				animation: 150,
				fallbackOnBody: true,
				swapThreshold: 0.65,
				onEnd: function (evt) {
					let is_public = $(evt.item).attr("item-public") == "1";
					me.prepare_sorted_sidebar(is_public);
					me.update_sorted_sidebar();
				},
			});
		});
	}

	prepare_sorted_sidebar(is_public) {
		let pages = is_public ? this.public_pages : this.private_pages;
		if (is_public) {
			this.sorted_public_items = this.sort_sidebar(
				this.sidebar.find(".standard-sidebar-section").last(),
				pages
			);
		} else {
			this.sorted_private_items = this.sort_sidebar(
				this.sidebar.find(".standard-sidebar-section").first(),
				pages
			);
		}

		this.sidebar_pages.pages = [...this.public_pages, ...this.private_pages];
		this.cached_pages = this.sidebar_pages;
	}

	sort_sidebar($sidebar_section, pages) {
		let sorted_items = [];
		Array.from($sidebar_section.find(".sidebar-item-container")).forEach((page, i) => {
			let parent_page = "";

			if (page.closest(".nested-container").classList.contains("sidebar-child-item")) {
				parent_page = page.parentElement.parentElement.attributes["item-name"].value;
			}

			sorted_items.push({
				title: page.attributes["item-name"].value,
				parent_page: parent_page,
				public: page.attributes["item-public"].value,
			});

			let $drop_icon = $(page).find(".sidebar-item-control .drop-icon").first();
			if ($(page).find(".sidebar-child-item > *").length != 0) {
				$drop_icon.removeClass("hidden");
			} else {
				$drop_icon.addClass("hidden");
			}

			let from_index = pages.findIndex((p) => p.title == page.attributes["item-name"].value);
			let element = pages[from_index];
			element.parent_page = parent_page;
			if (from_index != i) {
				pages.splice(from_index, 1);
				pages.splice(i, 0, element);
			}
		});
		return sorted_items;
	}

	update_sorted_sidebar() {
		if (this.sorted_public_items || this.sorted_private_items) {
			frappe.call({
				method: "frappe.desk.doctype.workspace.workspace.sort_pages",
				args: {
					sb_public_items: this.sorted_public_items,
					sb_private_items: this.sorted_private_items,
				},
				callback: function (res) {
					if (res.message) {
						let message = `Sidebar Updated Successfully`;
						frappe.show_alert({ message: __(message), indicator: "green" });
					}
				},
			});
		}
	}

	make_blocks_sortable() {
		let me = this;
		this.page_sortable = Sortable.create(
			this.page.main.find(".codex-editor__redactor").get(0),
			{
				handle: ".drag-handle",
				draggable: ".ce-block",
				animation: 150,
				onEnd: function (evt) {
					me.editor.blocks.move(evt.newIndex, evt.oldIndex);
				},
				setData: function () {
					//Do Nothing
				},
			}
		);
	}

	initialize_new_page() {
		var me = this;
		this.get_parent_pages();
		const d = new frappe.ui.Dialog({
			title: __("New Workspace"),
			fields: [
				{
					label: __("Title"),
					fieldtype: "Data",
					fieldname: "title",
					reqd: 1,
				},
				{
					label: __("Parent"),
					fieldtype: "Select",
					fieldname: "parent",
					options: this.private_parent_pages,
				},
				{
					label: __("Public"),
					fieldtype: "Check",
					fieldname: "is_public",
					depends_on: `eval:${this.has_access}`,
					onchange: function () {
						d.set_df_property(
							"parent",
							"options",
							this.get_value() ? me.public_parent_pages : me.private_parent_pages
						);
						d.set_df_property("icon", "hidden", this.get_value() ? 0 : 1);
						d.set_df_property("indicator_color", "hidden", this.get_value() ? 1 : 0);
					},
				},
				{
					fieldtype: "Column Break",
				},
				{
					label: __("Icon"),
					fieldtype: "Icon",
					fieldname: "icon",
					hidden: 1,
				},
				{
					label: __("Indicator color"),
					fieldtype: "Select",
					fieldname: "indicator_color",
					options: this.indicator_colors,
				},
			],
			primary_action_label: __("Create"),
			primary_action: (values) => {
				values.title = strip_html(values.title);
				if (!this.validate_page(values)) return;
				d.hide();
				this.initialize_editorjs_undo();
				this.setup_customization_buttons({ is_editable: true });

				let name = values.title + (values.is_public ? "" : "-" + frappe.session.user);
				let blocks = [
					{
						type: "header",
						data: { text: values.title },
					},
				];

				let new_page = {
					content: JSON.stringify(blocks),
					name: name,
					label: name,
					title: values.title,
					public: values.is_public || 0,
					for_user: values.is_public ? "" : frappe.session.user,
					icon: values.icon,
					indicator_color: values.indicator_color,
					parent_page: values.parent || "",
					is_editable: true,
					selected: true,
				};

				this.editor
					.render({
						blocks: blocks,
					})
					.then(async () => {
						if (this.editor.configuration.readOnly) {
							this.is_read_only = false;
							await this.editor.readOnly.toggle();
						}

						frappe.call({
							method: "frappe.desk.doctype.workspace.workspace.new_page",
							args: {
								new_page: new_page,
							},
							callback: function (res) {
								if (res.message) {
									let message = __("Workspace {0} Created Successfully", [
										new_page.title.bold(),
									]);
									frappe.show_alert({
										message: message,
										indicator: "green",
									});
								}
							},
						});

						this.update_cached_values(new_page, new_page, true, true);

						let pre_url = new_page.public ? "" : "private/";
						let route = pre_url + frappe.router.slug(new_page.title);
						frappe.set_route(route);

						this.make_sidebar();
						this.show_sidebar_actions();
						localStorage.setItem("new_workspace", JSON.stringify(new_page));
					});
			},
		});
		d.show();
	}

	validate_page(new_page, old_page) {
		let message = "";
		let [from_pages, to_pages] = new_page.is_public
			? [this.private_pages, this.public_pages]
			: [this.public_pages, this.private_pages];

		let section = this.sidebar_categories[new_page.is_public];

		if (to_pages && to_pages.filter((p) => p.title == new_page.title)[0]) {
			message = __("Page with title {0} already exist.", [new_page.title.bold()]);
		}

		if (frappe.router.doctype_route_exist(frappe.router.slug(new_page.title))) {
			message = __("Doctype with same route already exist. Please choose different title.");
		}

		let child_pages = old_page && from_pages.filter((p) => p.parent_page == old_page.title);
		if (child_pages) {
			child_pages.every((child_page) => {
				if (to_pages && to_pages.find((p) => p.title == child_page.title)) {
					message = __(
						"One of the child page with name {0} already exist in {1} Section. Please update the name of the child page first before moving",
						[child_page.title.bold(), section.bold()]
					);
					cur_dialog.hide();
					return false;
				}
				return true;
			});
		}

		if (message) {
			frappe.throw(__(message));
			return false;
		}
		return true;
	}

	add_page_to_sidebar(page) {
		let $sidebar = $(".standard-sidebar-section");
		let item = { ...page };

		item.selected = true;
		item.is_editable = true;

		let $sidebar_item = this.sidebar_item_container(item);

		this.add_sidebar_actions(item, $sidebar_item.find(".sidebar-item-control"), true);

		$sidebar_item.find(".sidebar-item-control .drag-handle").css("margin-right", "8px");

		let sidebar_section = item.is_public ? $sidebar[1] : $sidebar[0];

		if (!item.parent) {
			!item.is_public && $sidebar.first().removeClass("hidden");
			$sidebar_item.appendTo(sidebar_section);
		} else {
			let $item_container = $(sidebar_section).find(`[item-name="${item.parent}"]`);
			let $child_section = $item_container.find(".sidebar-child-item");
			let $drop_icon = $item_container.find(".drop-icon");
			if (!$child_section[0]) {
				$child_section = $(
					`<div class="sidebar-child-item hidden nested-container"></div>`
				).appendTo($item_container);
				$drop_icon.toggleClass("hidden");
			}
			$sidebar_item.appendTo($child_section);
			$child_section.removeClass("hidden");
			$item_container.find(".drop-icon.hidden").removeClass("hidden");
			$item_container.find(".drop-icon use").attr("href", "#es-line-up");
		}

		let section = item.is_public ? "public" : "private";
		if (
			this.sidebar_items &&
			this.sidebar_items[section] &&
			!this.sidebar_items[section][item.title]
		) {
			this.sidebar_items[section][item.title] = $sidebar_item;
		}
	}

	initialize_editorjs(blocks) {
		this.tools = {
			header: {
				class: this.blocks["header"],
				inlineToolbar: ["HeaderSize", "bold", "italic", "link"],
				config: {
					default_size: 4,
				},
			},
			paragraph: {
				class: this.blocks["paragraph"],
				inlineToolbar: ["HeaderSize", "bold", "italic", "link"],
				config: {
					placeholder: __("Choose a block or continue typing"),
				},
			},
			chart: {
				class: this.blocks["chart"],
				config: {
					page_data: this.page_data || [],
				},
			},
			card: {
				class: this.blocks["card"],
				config: {
					page_data: this.page_data || [],
				},
			},
			shortcut: {
				class: this.blocks["shortcut"],
				config: {
					page_data: this.page_data || [],
				},
			},
			onboarding: {
				class: this.blocks["onboarding"],
				config: {
					page_data: this.page_data || [],
				},
			},
			quick_list: {
				class: this.blocks["quick_list"],
				config: {
					page_data: this.page_data || [],
				},
			},
			number_card: {
				class: this.blocks["number_card"],
				config: {
					page_data: this.page_data || [],
				},
			},
			custom_block: {
				class: this.blocks["custom_block"],
				config: {
					page_data: this.page_data || [],
				},
			},
			spacer: this.blocks["spacer"],
			HeaderSize: frappe.workspace_block.tunes["header_size"],
		};

		this.editor = new EditorJS({
			data: {
				blocks: blocks || [],
			},
			tools: this.tools,
			autofocus: false,
			readOnly: true,
			logLevel: "ERROR",
		});
	}

	save_page(page) {
		let me = this;
		this.current_page = { name: page.title, public: page.public };

		return this.editor
			.save()
			.then((outputData) => {
				let new_widgets = {};

				outputData.blocks.forEach((item) => {
					if (item.data.new) {
						if (!new_widgets[item.type]) {
							new_widgets[item.type] = [];
						}
						new_widgets[item.type].push(item.data.new);
						delete item.data["new"];
					}
				});

				let blocks = outputData.blocks.filter(
					(item) =>
						item.type != "card" ||
						(item.data.card_name !== "Custom Documents" &&
							item.data.card_name !== "Custom Reports")
				);

				if (
					page.content == JSON.stringify(blocks) &&
					Object.keys(new_widgets).length === 0
				) {
					this.setup_customization_buttons(page);
					frappe.show_alert({
						message: __("No changes made on the page"),
						indicator: "warning",
					});
					return false;
				}

				this.create_page_skeleton();
				page.content = JSON.stringify(blocks);
				frappe.call({
					method: "frappe.desk.doctype.workspace.workspace.save_page",
					args: {
						title: page.title,
						public: page.public || 0,
						new_widgets: new_widgets,
						blocks: JSON.stringify(blocks),
					},
					callback: function (res) {
						if (res.message) {
							me.discard = true;
							me.update_cached_values(page, page);
							me.reload();
							frappe.show_alert({
								message: __("Page Saved Successfully"),
								indicator: "green",
							});
						}
					},
				});
				return true;
			})
			.catch((error) => {
				error;
				// console.log('Saving failed: ', error);
			});
	}

	reload() {
		this.sorted_public_items = [];
		this.sorted_private_items = [];
		this.setup_pages(true);
		this.discard = false;
		this.undo.readOnly = true;
	}

	create_page_skeleton() {
		if (this.body.find(".workspace-skeleton").length) return;

		this.body.prepend(frappe.render_template("workspace_loading_skeleton"));
		this.body.find(".codex-editor").addClass("hidden");
	}

	remove_page_skeleton() {
		this.body.find(".codex-editor").removeClass("hidden");
		this.body.find(".workspace-skeleton").remove();
	}

	create_sidebar_skeleton() {
		if ($(".workspace-sidebar-skeleton").length) return;

		$(frappe.render_template("workspace_sidebar_loading_skeleton")).insertBefore(this.sidebar);
		this.sidebar.addClass("hidden");
	}

	remove_sidebar_skeleton() {
		try {
			// Always remove the hidden class from the sidebar to ensure it's visible
			if (this.sidebar && this.sidebar.length) {
				this.sidebar.removeClass("hidden");
				// Force display if still hidden due to other CSS rules
				if (!this.sidebar.is(':visible')) {
					this.sidebar.css('display', '');
				}
			}
			
			// Remove the skeleton loading element
			$(".workspace-sidebar-skeleton").remove();
			
			// Additional safety check: ensure global sidebar is visible
			const globalSidebar = $("#left-sidebar .layout-side-section-content");
			if (globalSidebar.length) {
				const deskSidebar = globalSidebar.find('.desk-sidebar');
				if (deskSidebar.length && deskSidebar.hasClass('hidden')) {
					deskSidebar.removeClass('hidden');
				}
			}
		} catch (error) {
			console.error('Error removing sidebar skeleton:', error);
			// Even if there's an error, try basic cleanup
			if (this.sidebar) {
				this.sidebar.removeClass("hidden").css('display', '');
			}
			$(".workspace-sidebar-skeleton").remove();
		}
	}

	setupSidebarVisibilityCheck() {
		// Check sidebar visibility after workspace loading
		setTimeout(() => {
			this.checkAndFixSidebarVisibility();
		}, 1000);
		
		// Additional safety check for slower connections
		setTimeout(() => {
			this.checkAndFixSidebarVisibility();
		}, 3000);
		
		// Content monitoring no longer needed
	}

	setupSidebarContentMonitoring() {
		// DISABLED: Aggressive monitoring was causing blinking
		// Instead, just log when content gets cleared to identify the source
		
		console.log('🔧 Setting up content clearing detection...');
		
		// Monitor for content clearing (detection only, no rebuilding)
		let lastContentLength = 0;
		let clearingDetected = false;
		
		const contentDetector = setInterval(() => {
			if (this.sidebar && this.sidebar.length) {
				const currentContentLength = this.sidebar.html().length;
				
				// Detect when content gets cleared
				if (lastContentLength > 1000 && currentContentLength < 100) {
					if (!clearingDetected) {
						console.log('🔧 ⚠️ CONTENT CLEARING DETECTED!', {
							from: lastContentLength,
							to: currentContentLength,
							route: frappe.get_route_str(),
							timestamp: new Date().toISOString()
						});
						
						// Log stack trace to see what cleared it
						console.trace('🔧 Content clearing stack trace');
						clearingDetected = true;
						
						// Stop further detection for this session
						clearInterval(contentDetector);
					}
				}
				
				lastContentLength = currentContentLength;
			}
		}, 500); // Check every 500ms for more precise detection
		
		// Auto-stop detection after 30 seconds
		setTimeout(() => {
			clearInterval(contentDetector);
			if (!clearingDetected) {
				console.log('🔧 ✅ No content clearing detected in 30 seconds');
			}
		}, 30000);
	}

	protectSidebarContent() {
		if (!this.sidebar || !this.sidebar.length) return;
		
		console.log('🔧 Adding comprehensive content protection to sidebar');
		
		// Store original content
		const originalContent = this.sidebar.html();
		const contentLength = originalContent.length;
		
		if (contentLength < 1000) {
			console.log('🔧 Warning: Protecting sidebar with minimal content:', contentLength);
			return;
		}
		
		// Store reference to the sidebar element
		const sidebarElement = this.sidebar[0];
		if (!sidebarElement) {
			console.log('🔧 No DOM element found for sidebar protection');
			return;
		}
		
		// Use MutationObserver to catch ALL DOM changes
		const observer = new MutationObserver((mutations) => {
			let contentCleared = false;
			let clearingMutation = null;
			
			mutations.forEach((mutation) => {
				// Check if content was removed/cleared
				if (mutation.type === 'childList') {
					const currentContent = sidebarElement.innerHTML.length;
					if (currentContent < 1000 && originalContent.length > 1000) {
						contentCleared = true;
						clearingMutation = mutation;
					}
				}
				
				// Check if element attributes changed (could indicate hiding)
				if (mutation.type === 'attributes') {
					const attributeName = mutation.attributeName;
					if (attributeName === 'style' || attributeName === 'class') {
						console.log('🔧 Sidebar attribute changed:', attributeName, 'new value:', sidebarElement.getAttribute(attributeName));
					}
				}
			});
			
			if (contentCleared && clearingMutation) {
				console.log('🔧 ⚠️ CONTENT CLEARING CAUGHT BY MUTATION OBSERVER!', {
					mutationType: clearingMutation.type,
					target: clearingMutation.target,
					removedNodes: clearingMutation.removedNodes.length,
					addedNodes: clearingMutation.addedNodes.length,
					contentBefore: originalContent.length,
					contentAfter: sidebarElement.innerHTML.length
				});
				
				console.log('🔧 Mutation details:', clearingMutation);
				console.trace('🔧 Content clearing mutation stack trace');
				
				// PREVENT the clearing by restoring content immediately
				console.log('🔧 Restoring sidebar content...');
				sidebarElement.innerHTML = originalContent;
				
				// Ensure visibility
				this.sidebar.removeClass('hidden').css('display', '');
				console.log('🔧 ✅ Content restored!');
			}
		});
		
		// Observe all changes to the sidebar element
		observer.observe(sidebarElement, {
			childList: true,        // Monitor child elements being added/removed
			subtree: true,         // Monitor all descendant elements
			attributes: true,      // Monitor attribute changes
			attributeOldValue: true,
			characterData: true,   // Monitor text content changes
			characterDataOldValue: true
		});
		
		// Also override jQuery methods as backup
		const originalHtml = this.sidebar.html;
		const originalEmpty = this.sidebar.empty;
		const originalRemove = this.sidebar.remove;
		
		// Protect against .html('') or .html() with empty content
		this.sidebar.html = function(content) {
			if (arguments.length === 0) {
				return originalHtml.call(this);
			} else if (typeof content === 'string' && content.length < 100) {
				console.log('🔧 ⚠️ BLOCKED jQuery .html() attempt to clear sidebar content!');
				console.trace('🔧 jQuery content clearing attempt blocked');
				return this;
			} else {
				console.log('🔧 Allowing jQuery sidebar content update:', content.length, 'characters');
				return originalHtml.call(this, content);
			}
		};
		
		// Protect against .empty()
		this.sidebar.empty = function() {
			console.log('🔧 ⚠️ BLOCKED jQuery .empty() attempt!');
			console.trace('🔧 jQuery empty attempt blocked');
			return this;
		};
		
		// Store the observer for cleanup
		this.sidebarObserver = observer;
		
		console.log('🔧 ✅ Comprehensive sidebar protection active (MutationObserver + jQuery overrides)');
	}

	checkAndFixSidebarVisibility() {
		try {
			// Check if sidebar exists but is hidden
			if (this.sidebar && this.sidebar.length) {
				const isHidden = this.sidebar.hasClass('hidden') || !this.sidebar.is(':visible');
				const hasSkeletonLoading = $(".workspace-sidebar-skeleton").length > 0;
				
				if (isHidden || hasSkeletonLoading) {
					// Force remove skeleton and show sidebar
					$(".workspace-sidebar-skeleton").remove();
					this.sidebar.removeClass('hidden').css('display', '');
					
					// Ensure sidebar is marked as preserved
					this.sidebar.attr('data-preserved', 'true');
					this.sidebar.attr('data-workspace-sidebar', 'true');
					
					// Also check global sidebar
					const globalSidebar = $("#left-sidebar .layout-side-section-content");
					if (globalSidebar.length) {
						const deskSidebar = globalSidebar.find('.desk-sidebar');
						if (deskSidebar.length) {
							deskSidebar.removeClass('hidden').css('display', '');
							deskSidebar.attr('data-preserved', 'true');
						}
					}
				}
			} else {
				// No sidebar found - try to restore from global sidebar
				const globalSidebar = $("#left-sidebar .layout-side-section-content");
				const deskSidebar = globalSidebar.find('.desk-sidebar[data-workspace-sidebar="true"]');
				if (deskSidebar.length) {
					this.sidebar = deskSidebar;
					this.sidebar.removeClass('hidden').css('display', '');
				}
			}
		} catch (error) {
			console.error('Error in sidebar visibility check:', error);
		}
	}

	register_awesomebar_shortcut() {
		"abcdefghijklmnopqrstuvwxyz".split("").forEach((letter) => {
			const default_shortcut = {
				action: (e) => {
					$("#navbar-search").focus();
					return false; // don't prevent default = type the letter in awesomebar
				},
				page: this.page,
			};
			frappe.ui.keys.add_shortcut({ shortcut: letter, ...default_shortcut });
			frappe.ui.keys.add_shortcut({ shortcut: `shift+${letter}`, ...default_shortcut });
		});
	}
};

// Global debug function to force sidebar visibility
window.forceSidebarVisible = function() {
	console.log('🔧 Forcing sidebar visibility...');
	const globalSidebar = $("#left-sidebar .layout-side-section-content");
	
	// Remove any skeleton loaders
	$(".workspace-sidebar-skeleton").remove();
	
	// Find and show all desk sidebars
	const deskSidebars = globalSidebar.find('.desk-sidebar');
	console.log('🔧 Found desk sidebars:', deskSidebars.length);
	
	deskSidebars.each(function() {
		const $sidebar = $(this);
		$sidebar.removeClass('hidden').css('display', '');
		$sidebar.attr('data-preserved', 'true');
		$sidebar.attr('data-workspace-sidebar', 'true');
		console.log('🔧 Made sidebar visible:', $sidebar.is(':visible'));
	});
	
	// If no desk sidebars exist and we have workspace instance, try to recreate
	if (deskSidebars.length === 0 && window.frappe && frappe.workspace) {
		console.log('🔧 No desk sidebars found, attempting to recreate...');
		frappe.workspace.make_sidebar();
	}
	
	return {
		globalSidebarExists: globalSidebar.length > 0,
		deskSidebars: deskSidebars.length,
		workspaceInstance: !!(window.frappe && frappe.workspace)
	};
};

// Immediate fix function for sidebar content
window.fixWorkspaceSidebar = function() {
	console.log('🔧 === FIXING WORKSPACE SIDEBAR ===');
	
	if (!frappe.workspace) {
		console.log('🔧 No workspace instance found');
		return false;
	}
	
	const sidebar = frappe.workspace.sidebar;
	if (!sidebar || sidebar.length === 0) {
		console.log('🔧 No sidebar element found');
		return false;
	}
	
	const currentContent = sidebar.html().length;
	console.log('🔧 Current sidebar content length:', currentContent);
	
	if (currentContent < 1000) {
		console.log('🔧 Content missing, rebuilding sidebar...');
		
		// Ensure data is available
		if (!frappe.workspace.all_pages || frappe.workspace.all_pages.length === 0) {
			console.log('🔧 No page data available, loading pages first...');
			frappe.workspace.setup_pages(true);
		} else {
			console.log('🔧 Page data available:', frappe.workspace.all_pages.length, 'pages');
			frappe.workspace.make_sidebar();
			
			// Verify content was added
			const newContent = sidebar.html().length;
			console.log('🔧 After rebuild, content length:', newContent);
			
			if (newContent > 1000) {
				console.log('🔧 ✅ Sidebar fixed successfully!');
				
				// Add protection against future clearing
				sidebar.on('DOMSubtreeModified', function() {
					if ($(this).html().length < 1000) {
						console.log('🔧 Content cleared detected, rebuilding...');
						setTimeout(() => frappe.workspace.make_sidebar(), 100);
					}
				});
				
				return true;
			} else {
				console.log('🔧 ❌ Rebuild failed');
				return false;
			}
		}
	} else {
		console.log('🔧 ✅ Sidebar content already present');
		return true;
	}
};

// DISABLED: Auto-fix was contributing to blinking
// if (window.frappe && frappe.workspace) {
// 	setTimeout(() => {
// 		const contentLength = frappe.workspace.sidebar ? frappe.workspace.sidebar.html().length : 0;
// 		if (contentLength < 1000) {
// 			console.log('🔧 Auto-fixing sidebar on load...');
// 			window.fixWorkspaceSidebar();
// 		}
// 	}, 1000);
// }

// Debug function to inspect sidebar CSS and layout
window.debugSidebarCSS = function() {
	console.log('🔍 === SIDEBAR CSS DEBUG ===');
	
	const leftSidebar = $("#left-sidebar");
	const globalSidebar = $("#left-sidebar .layout-side-section-content");
	const deskSidebars = globalSidebar.find('.desk-sidebar');
	
	console.log('🔍 Left Sidebar Container:', {
		exists: leftSidebar.length > 0,
		visible: leftSidebar.is(':visible'),
		display: leftSidebar.css('display'),
		visibility: leftSidebar.css('visibility'),
		opacity: leftSidebar.css('opacity'),
		width: leftSidebar.css('width'),
		height: leftSidebar.css('height'),
		position: leftSidebar.css('position'),
		zIndex: leftSidebar.css('z-index'),
		left: leftSidebar.css('left'),
		top: leftSidebar.css('top'),
		transform: leftSidebar.css('transform'),
		overflow: leftSidebar.css('overflow')
	});
	
	console.log('🔍 Global Sidebar Content:', {
		exists: globalSidebar.length > 0,
		visible: globalSidebar.is(':visible'),
		display: globalSidebar.css('display'),
		visibility: globalSidebar.css('visibility'),
		opacity: globalSidebar.css('opacity'),
		width: globalSidebar.css('width'),
		height: globalSidebar.css('height'),
		innerHTML: globalSidebar.html().length,
		children: globalSidebar.children().length
	});
	
	if (deskSidebars.length > 0) {
		deskSidebars.each(function(index) {
			const $sidebar = $(this);
			console.log(`🔍 Desk Sidebar ${index}:`, {
				visible: $sidebar.is(':visible'),
				display: $sidebar.css('display'),
				visibility: $sidebar.css('visibility'),
				opacity: $sidebar.css('opacity'),
				width: $sidebar.css('width'),
				height: $sidebar.css('height'),
				position: $sidebar.css('position'),
				zIndex: $sidebar.css('z-index'),
				innerHTML: $sidebar.html().length,
				classes: $sidebar.attr('class'),
				preserved: $sidebar.attr('data-preserved'),
				workspace: $sidebar.attr('data-workspace-sidebar'),
				offsetWidth: $sidebar[0].offsetWidth,
				offsetHeight: $sidebar[0].offsetHeight,
				clientWidth: $sidebar[0].clientWidth,
				clientHeight: $sidebar[0].clientHeight,
				scrollWidth: $sidebar[0].scrollWidth,
				scrollHeight: $sidebar[0].scrollHeight,
				boundingRect: $sidebar[0].getBoundingClientRect()
			});
		});
	} else {
		console.log('🔍 No desk sidebars found');
	}
	
	// Check for any CSS rules that might be hiding the sidebar
	const bodyClasses = $('body').attr('class');
	const bodyDataAttrs = {
		route: $('body').attr('data-route'),
		sidebar: $('body').attr('data-sidebar'),
		persistentSidebar: $('body').attr('data-persistent-sidebar')
	};
	
	console.log('🔍 Body Classes & Data:', {
		classes: bodyClasses,
		dataAttributes: bodyDataAttrs
	});
	
	// Check computed styles
	if (deskSidebars.length > 0) {
		const computedStyle = window.getComputedStyle(deskSidebars[0]);
		console.log('🔍 Computed Style:', {
			display: computedStyle.display,
			visibility: computedStyle.visibility,
			opacity: computedStyle.opacity,
			width: computedStyle.width,
			height: computedStyle.height,
			position: computedStyle.position,
			zIndex: computedStyle.zIndex,
			transform: computedStyle.transform,
			left: computedStyle.left,
			top: computedStyle.top,
			margin: computedStyle.margin,
			padding: computedStyle.padding
		});
	}
	
	console.log('🔍 === END SIDEBAR CSS DEBUG ===');
};

// Debug function to force sidebar with extreme CSS overrides
window.forceSidebarVisibleExtreme = function() {
	console.log('🚨 EXTREME SIDEBAR FORCE');
	
	const globalSidebar = $("#left-sidebar .layout-side-section-content");
	const leftSidebar = $("#left-sidebar");
	
	// Force left sidebar container visible
	leftSidebar.css({
		'display': 'block !important',
		'visibility': 'visible !important',
		'opacity': '1 !important',
		'width': '250px !important',
		'height': '100vh !important',
		'position': 'fixed !important',
		'left': '0 !important',
		'top': '0 !important',
		'z-index': '9999 !important',
		'background': 'white !important',
		'border-right': '1px solid #ccc !important'
	});
	
	// Force global sidebar content visible
	globalSidebar.css({
		'display': 'block !important',
		'visibility': 'visible !important',
		'opacity': '1 !important',
		'width': '100% !important',
		'height': '100% !important'
	});
	
	// Force all desk sidebars visible
	const deskSidebars = globalSidebar.find('.desk-sidebar');
	deskSidebars.css({
		'display': 'block !important',
		'visibility': 'visible !important',
		'opacity': '1 !important',
		'width': '100% !important',
		'height': 'auto !important',
		'position': 'relative !important',
		'background': '#f8f9fa !important',
		'padding': '10px !important'
	});
	
	console.log('🚨 Applied extreme CSS overrides');
	return {
		leftSidebarVisible: leftSidebar.is(':visible'),
		globalSidebarVisible: globalSidebar.is(':visible'),
		deskSidebarsVisible: deskSidebars.is(':visible'),
		deskSidebarsCount: deskSidebars.length
	};
};

