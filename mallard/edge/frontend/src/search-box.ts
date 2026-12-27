import { css, html, LitElement, nothing, PropertyValues } from "lit";
import { property, query, state } from "lit/decorators.js";
import store, { RootState } from "./store";
import { RequestState } from "./types";
import { Action } from "redux";
import {
  setSearchString,
  thunkDoAutocomplete,
  thunkTextSearch,
} from "./thumbnail-grid-slice";
import "@material/web/all";
import {
  AutocompleteMenu,
  completeSearch,
  completeToken,
} from "./autocomplete";
import "app-datepicker";
import { AppDatePicker } from "app-datepicker";
import { trim } from "lodash";
import { PlatformType } from "mallard-api";
import { connectRedux } from "./connected-element";
import { MdDialog, MdFilledTextField } from "@material/web/all";

/**
 * Condition specified when searching by dates.
 */
enum DateCondition {
  /** We want results before this date. */
  BEFORE,
  /** We want results after this date. */
  AFTER,
  /** We want results from this exact date. */
  ON,
}

/**
 * Main search box in the MALLARD app.
 */
export class SearchBox extends LitElement {
  static readonly tagName = "search-box";

  /** Maps date conditions to directives to add to the search. */
  private static readonly dateConditionToDirective = new Map([
    [DateCondition.BEFORE, "before"],
    [DateCondition.ON, "date"],
    [DateCondition.AFTER, "after"],
  ]);

  /** Maps platform conditions to the strings that we can use in the
   *  platform directive. */
  private static readonly platformToDirectiveChoice = new Map([
    [PlatformType.GROUND, "ground"],
    [PlatformType.AERIAL, "aerial"],
  ]);

  static styles = css`
    #search {
      width: var(--search-box-width, 20vw);
      min-width: var(--search-box-min-width, 250px);
    }

    #clear_button {
      position: absolute;
      z-index: 99;
      right: 0;
      top: 4px;
      color: hsl(107, 10%, 50%);
    }

    .autocomplete {
      position: relative;
      display: inline-block;
      width: var(--search-box-width, auto);
    }

    .autocomplete-content {
      position: absolute;
      border: 1px solid var(--md-sys-color-outline);
      border-bottom: none;
      border-top: none;
      z-index: 99;
      /*position the autocomplete items to be the same width as the container:*/
      top: 100%;
      left: 0;
      right: 0;
    }

    .autocomplete-background {
      width: var(--search-box-width, 20vw);
      min-width: var(--search-box-min-width, 250px);
    }

    md-list-item:hover,
    md-list-item.active {
      background-color: var(--md-sys-color-secondary) !important;
      --md-list-item-label-text-color: var(--md-sys-color-on-secondary);
    }

    [role="status"] {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }

    app-date-picker {
      /* Use matching colors for the date picker. */
      --app-primary: var(--md-sys-color-primary);
      --app-selected-hover: var(--md-sys-color-primary);
      --app-hover: var(--md-sys-color-primary);
    }
  `;

  /**
   * Name for the custom event signaling that the search string has
   * changed.
   */
  static SEARCH_STRING_CHANGED_EVENT_NAME = `${SearchBox.tagName}-search-string-changed`;

  /**
   * Name for the custom event signaling that a search has been run.
   */
  static SEARCH_STARTED_EVENT_NAME = `${SearchBox.tagName}-search-started`;

  /** Name for the custom event signaling that the search string should be
   * cleared.
   */
  static CLEAR_SEARCH_STRING_EVENT_NAME = `${SearchBox.tagName}-clear-search-string`;

  /** Name for the custom event signaling that the autocomplete suggestions
   * should be cleared.
   */
  static HIDE_AUTOCOMPLETE_EVENT_NAME = `${SearchBox.tagName}-hide-autocomplete`;

  /**
   * Suggested completions that will be shown below the search bar.
   */
  @property({ type: Array })
  autocompleteSuggestions: string[] = [];

  /** Whether to show the loading indicator. */
  @property({ type: Boolean })
  showProgress: boolean = false;

  /** The string to show in the search box. */
  @property()
  searchString: string = "";

  /** Which autocomplete menu to show. */
  @property({ attribute: false })
  autocompleteMenu: AutocompleteMenu = AutocompleteMenu.NONE;

  /** Whether to show the clear button. */
  @state()
  showClear: boolean = false;

  /** Keep focus in the field while navigating the text suggestions. */
  @state()
  private activeIndex = -1;

  @query("#search", true)
  private searchBox!: MdFilledTextField;

  @query("#date_picker_dialog", true)
  private datePickerDialog!: MdDialog;

  @query("#date_picker", true)
  private datePicker!: AppDatePicker;

  /** Keeps track of which date condition the user selected. */
  private selectedDateCondition: DateCondition = DateCondition.ON;

  /** Focus the input rather than the custom-element host. */
  override focus(): void {
    this.searchBox.focus();
  }

  /**
   * Clears the search box.
   * @private
   */
  private clear(): void {
    this.dispatchEvent(
      new CustomEvent(SearchBox.CLEAR_SEARCH_STRING_EVENT_NAME, {
        bubbles: true,
        composed: false,
      })
    );
  }

  /**
   * Run whenever the user changes the text in the search box.
   * @private
   */
  private onTextChange(): void {
    this.activeIndex = -1;
    // Indicate that the text changed.
    this.dispatchEvent(
      new CustomEvent<string>(SearchBox.SEARCH_STRING_CHANGED_EVENT_NAME, {
        bubbles: true,
        composed: false,
        detail: this.searchBox.value.trim(),
      })
    );
  }

  /**
   * Performs a search by firing the proper events.
   * @param {string} suggestion Optional completion selected by click or Enter.
   * @private
   */
  private startSearch(suggestion?: string): void {
    if (suggestion !== undefined) {
      // Remove any ellipses before completing the query.
      this.searchBox.value = completeSearch(
        this.searchBox.value,
        trim(suggestion, ".")
      );
    }
    this.dispatchEvent(
      new CustomEvent<string>(SearchBox.SEARCH_STARTED_EVENT_NAME, {
        bubbles: true,
        composed: false,
        detail: this.searchBox.value.trim(),
      })
    );

    this.hideAutocomplete();
  }

  /** Dismiss suggestions without changing the query. */
  private hideAutocomplete(): void {
    this.activeIndex = -1;
    this.dispatchEvent(
      new CustomEvent(SearchBox.HIDE_AUTOCOMPLETE_EVENT_NAME, {
        bubbles: true,
        composed: false,
      })
    );
  }

  /**
   * Run whenever a key is pressed while the search box is active.
   * @param {KeyboardEvent} event The event that occurred.
   * @private
   */
  private onKeyDown(event: KeyboardEvent): void {
    // Let the input method handle its own candidate list.
    if (event.isComposing) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) {
        this.startSearch(this.autocompleteSuggestions[this.activeIndex]);
      }
      return;
    }

    const count = this.autocompleteSuggestions.length;
    if (
      !count ||
      event.shiftKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) {
      return;
    }
    if (event.key === "Escape") {
      this.hideAutocomplete();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      this.activeIndex = (this.activeIndex + 1) % count;
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      this.activeIndex =
        this.activeIndex <= 0 ? count - 1 : this.activeIndex - 1;
    }
  }

  /**
   * Run whenever a date condition button is clicked.
   * @param {condition} condition The button that was clicked.
   * @private
   */
  private onDateConditionClick(condition: DateCondition): void {
    this.selectedDateCondition = condition;
    this.datePickerDialog.show();
  }

  /**
   * Adds a new token to the end of the current search string.
   * @param {string} newToken The new token to add.
   * @private
   */
  private addTokenToSearchString(newToken: string): void {
    this.searchBox.value = completeToken(this.searchBox.value, newToken);
    // Manually fire this event so that it updates the autocomplete.
    this.dispatchEvent(
      new CustomEvent<string>(SearchBox.SEARCH_STRING_CHANGED_EVENT_NAME, {
        bubbles: true,
        composed: false,
        detail: this.searchBox.value.trim(),
      })
    );
  }

  /**
   * Runs whenever a platform condition button is clicked.
   * @param {PlatformType} platform The button that was clicked.
   * @private
   */
  private onPlatformConditionClick(platform: PlatformType): void {
    // Find the right directive for the platform condition.
    const platformName = SearchBox.platformToDirectiveChoice.get(platform);

    // Add it to the search string.
    const newToken = `platform:${platformName}`;
    this.addTokenToSearchString(newToken);
  }

  /**
   * Run whenever the user clicks "ok" in the date picker. It modifies
   * the search correctly for the specified date condition.
   * @private
   */
  private onDateSelected(): void {
    // Get the current date selection.
    const selectedDate = this.datePicker.value;
    // Find the right directive for the date condition.
    const directive = SearchBox.dateConditionToDirective.get(
      this.selectedDateCondition
    );

    // Add it to the search string.
    const newToken = `${directive}:${selectedDate}`;
    this.addTokenToSearchString(newToken);
  }

  /**
   * Renders the HTML for the autocomplete menu.
   * @private
   * @return {unknown} The HTML that it rendered.
   */
  private renderAutocompleteMenu(): unknown {
    switch (this.autocompleteMenu) {
      case AutocompleteMenu.NONE:
        return nothing;

      case AutocompleteMenu.DATE:
        return html`<md-list-item class="center">
          <md-filled-tonal-button
            @click="${() => this.onDateConditionClick(DateCondition.BEFORE)}"
            >before</md-filled-tonal-button
          >
          <md-filled-tonal-button
            @click="${() => this.onDateConditionClick(DateCondition.ON)}"
            >date</md-filled-tonal-button
          >
          <md-filled-tonal-button
            @click="${() => this.onDateConditionClick(DateCondition.AFTER)}"
            >after</md-filled-tonal-button
          >
        </md-list-item>`;

      case AutocompleteMenu.PLATFORM:
        return html`<md-list-item class="center">
          <md-filled-tonal-button
            @click="${() => this.onPlatformConditionClick(PlatformType.GROUND)}"
            >ground</md-filled-tonal-button
          >
          <md-filled-tonal-button
            @click="${() => this.onPlatformConditionClick(PlatformType.AERIAL)}"
            >aerial</md-filled-tonal-button
          >
        </md-list-item>`;
    }
  }

  /**
   * Determines whether we should be displaying the autocomplete dropdown.
   * @private
   * @return {boolean} True if we should show it.
   */
  private get showAutocomplete(): boolean {
    return (
      this.autocompleteSuggestions.length > 0 ||
      this.autocompleteMenu != AutocompleteMenu.NONE
    );
  }

  /**
   * @inheritDoc
   */
  protected override render(): unknown {
    return html`
      <link rel="stylesheet" href="/static/mallard-edge.css" />

      <div class="autocomplete">
        <md-filled-text-field
          id="search"
          class="rounded"
          label="Search"
          value="${this.searchString}"
          @input="${this.onTextChange}"
          @keydown="${this.onKeyDown}"
          @blur="${() => (this.activeIndex = -1)}"
        >
          <md-icon slot="leading-icon">search</md-icon>
        </md-filled-text-field>
        <!-- Dialog for picking dates. -->
        <md-dialog id="date_picker_dialog">
          <div slot="headline">Select Date</div>
          <!-- lit-analyzer complains about this because it seemingly can't
               handle an element registered via a variable name. This warning
               can be ignored. -->
          <form slot="content" id="date_select" method="dialog">
            <app-date-picker
              min="1970-01-01"
              id="date_picker"
            ></app-date-picker>
          </form>
          <div slot="actions">
            <md-filled-button
              value="ok"
              form="date_select"
              @click="${this.onDateSelected}"
              >OK</md-filled-button
            >
            <md-text-button value="cancel" form="date_select"
              >Cancel</md-text-button
            >
          </div>
        </md-dialog>
        ${this.showClear
          ? html`<md-icon-button id="clear_button" @click="${this.clear}">
              <md-icon>close</md-icon>
            </md-icon-button>`
          : nothing}

        <div class="autocomplete-background">
          <span role="status"
            >${this.autocompleteSuggestions[this.activeIndex]}</span
          >
          ${this.showAutocomplete
            ? html`<md-list>
                ${this.renderAutocompleteMenu()}
                ${this.autocompleteSuggestions.map(
                  (s, index) => html`
                    <md-list-item
                      class="${index === this.activeIndex ? "active" : ""}"
                      @click="${() => this.startSearch(s)}"
                      >${s}</md-list-item
                    >
                  `
                )}
              </md-list>`
            : nothing}
          ${this.showProgress
            ? html`<md-circular-progress
                class="center"
                indeterminate
              ></md-circular-progress>`
            : nothing}
        </div>
      </div>
    `;
  }

  /** @inheritDoc */
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // A refreshed list may have a different suggestion at the same index.
    if (changed.has("autocompleteSuggestions") || changed.has("searchString")) {
      this.activeIndex = -1;
    }
  }

  /**
   * @inheritDoc
   */
  protected override updated(_changedProperties: PropertyValues) {
    super.updated(_changedProperties);

    if (_changedProperties.has("searchString")) {
      // Update the value in the text box.
      this.searchBox.value = this.searchString;
    }
  }
}

/**
 * Event fired when the search string is changed by the user. The detail
 * attribute contains the new search string.
 */
type SearchStringChangedEvent = CustomEvent<string>;

/**
 * Event fired when a search is initiated by the user. The detail attribute
 * contains the search string.
 */
type SearchStartedEvent = CustomEvent<string>;

/**
 * Extension of `SearchBox` that connects to Redux.
 */
export class ConnectedSearchBox extends connectRedux(store, SearchBox) {
  /** How many completion suggestions to show in the menu. */
  static NUM_SUGGESTIONS: number = 5;

  /**
   * @inheritDoc
   */
  override stateChanged(state: RootState): void {
    const searchState = state.imageView.search;

    this.autocompleteSuggestions =
      searchState.autocompleteSuggestions.textCompletions;
    this.autocompleteMenu = searchState.autocompleteSuggestions.menu;
    this.showProgress = searchState.queryState == RequestState.LOADING;
    this.searchString = searchState.searchString;
    this.showClear = searchState.searchString.length > 0;
  }

  /**
   * @inheritDoc
   */
  override mapEvents(): { [p: string]: (event: Event) => Action } {
    const handlers: { [p: string]: (event: Event) => Action } = {};

    // The fancy casting here is a hack to deal with the fact that
    // thunkDoAutocomplete produces an AsyncThunkAction but mapEvents is
    // typed as requiring an Action. However, it still works just fine with
    // an AsyncThunkAction.
    handlers[ConnectedSearchBox.SEARCH_STRING_CHANGED_EVENT_NAME] = (
      event: Event
    ) => {
      const searchEvent = event as SearchStringChangedEvent;

      if (searchEvent.detail.length < 3) {
        // We need at least three characters for meaningful autocomplete.
        return setSearchString({
          searchString: searchEvent.detail,
          clearAutocomplete: true,
        });
      } else {
        return thunkDoAutocomplete({
          searchString: searchEvent.detail,
          numSuggestions: ConnectedSearchBox.NUM_SUGGESTIONS,
        }) as unknown as Action;
      }
    };
    handlers[ConnectedSearchBox.SEARCH_STARTED_EVENT_NAME] = (event: Event) =>
      thunkTextSearch(
        (event as SearchStartedEvent).detail
      ) as unknown as Action;
    handlers[ConnectedSearchBox.HIDE_AUTOCOMPLETE_EVENT_NAME] = (_: Event) =>
      setSearchString({ clearAutocomplete: true });
    handlers[ConnectedSearchBox.CLEAR_SEARCH_STRING_EVENT_NAME] = (_: Event) =>
      setSearchString({ searchString: "", clearAutocomplete: true });

    return handlers;
  }
}
