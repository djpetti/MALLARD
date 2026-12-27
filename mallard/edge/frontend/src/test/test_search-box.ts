import {
  setSearchString,
  thunkDoAutocomplete,
  thunkTextSearch,
} from "../thumbnail-grid-slice";
import { ConnectedSearchBox } from "../search-box";
import each from "jest-each";
import {
  fakeState,
  fakeSuggestions,
  getShadowRoot,
} from "./element-test-utils";
import { RequestState } from "../types";
import {
  AutocompleteMenu,
  completeSearch,
  completeToken,
} from "../autocomplete";
import { AppDatePicker } from "app-datepicker";
import { faker } from "@faker-js/faker";
import { MdDialog, MdFilledTextField } from "@material/web/all";

jest.mock("../thumbnail-grid-slice", () => {
  return {
    setSearchString: jest.fn(),
    thunkDoAutocomplete: jest.fn(),
    thunkTextSearch: jest.fn(),
  };
});
const mockSetSearchString = setSearchString as jest.MockedFn<
  typeof setSearchString
>;
const mockThunkDoAutocomplete = thunkDoAutocomplete as jest.MockedFn<
  typeof thunkDoAutocomplete
>;
const mockThunkTextSearch = thunkTextSearch as jest.MockedFn<
  typeof thunkTextSearch
>;

jest.mock("../connected-element", () => ({
  // Turn connect() into a pass-through.
  connectRedux: jest.fn((_, elementClass) => elementClass),
}));
jest.mock("../store", () => ({
  // Mock this to avoid an annoying spurious console error from Redux.
  configureStore: jest.fn(),
}));

jest.mock("../autocomplete", () => {
  const realAutocomplete = jest.requireActual("../autocomplete");

  return {
    AutocompleteMenu: realAutocomplete.AutocompleteMenu,
    completeToken: jest.fn(),
    completeSearch: jest.fn(),
  };
});
const mockCompleteToken = completeToken as jest.MockedFn<typeof completeToken>;
const mockCompleteSearch = completeSearch as jest.MockedFn<
  typeof completeSearch
>;

describe("search-box", () => {
  /** Internal search-box to use for testing. */
  let searchBoxElement: ConnectedSearchBox;

  beforeAll(() => {
    // Manually register the custom element.
    customElements.define(ConnectedSearchBox.tagName, ConnectedSearchBox);
  });

  beforeEach(() => {
    // Set a faker seed.
    faker.seed(1337);

    // Reset mocks.
    jest.clearAllMocks();

    // Add the element.
    searchBoxElement = window.document.createElement(
      ConnectedSearchBox.tagName
    ) as ConnectedSearchBox;
    document.body.appendChild(searchBoxElement);
  });

  afterEach(() => {
    document.body.getElementsByTagName(ConnectedSearchBox.tagName)[0].remove();
  });

  each([
    ["has nothing", false, false],
    ["has suggestions", true, false],
    ["is loading", false, true],
    ["has suggestions and is loading", true, true],
  ]).it(
    "renders correctly when it %s",
    async (_, hasSuggestions: boolean, isLoading: boolean) => {
      // Arrange.
      // Add autocomplete suggestions.
      const suggestions = hasSuggestions
        ? [faker.lorem.words(), faker.lorem.words()]
        : [];
      searchBoxElement.autocompleteSuggestions = suggestions;

      // Show the loading indicator if needed.
      searchBoxElement.showProgress = isLoading;

      // Act.
      await searchBoxElement.updateComplete;

      // Assert.
      const root = getShadowRoot(ConnectedSearchBox.tagName);

      // It should have rendered the text field.
      const textField = root.querySelector("#search") as HTMLInputElement;
      expect(textField).not.toBeNull();

      if (suggestions.length > 0) {
        // It should be showing autocomplete suggestions.
        const suggestionElement = root.querySelector("md-list") as HTMLElement;
        expect(suggestionElement).not.toBeNull();

        // It should be showing the correct ones.
        expect(suggestionElement.children).toHaveLength(suggestions.length);
        for (let i = 0; i < suggestions.length; ++i) {
          const listItem = suggestionElement.children[i];
          expect(listItem.textContent).toContain(suggestions[i]);
        }
      } else {
        // It should not be showing the autocomplete dropdown.
        expect(root.querySelector("md-list")).toBeNull();
      }

      if (isLoading) {
        // It should be showing the loading indicator.
        expect(root.querySelector("md-circular-progress")).not.toBeNull();
      } else {
        // It should not be showing the loading indicator.
        expect(root.querySelector("md-circular-progress")).toBeNull();
      }
    }
  );

  it("focuses the search input when the component receives focus", async () => {
    await searchBoxElement.updateComplete;
    const field = searchBoxElement.shadowRoot?.querySelector(
      "#search"
    ) as MdFilledTextField;
    await field.updateComplete;

    searchBoxElement.focus();

    expect(searchBoxElement.shadowRoot?.activeElement).toBe(field);
  });

  it("renders the date autocomplete menu", async () => {
    // Arrange.
    // Show the menu.
    searchBoxElement.autocompleteMenu = AutocompleteMenu.DATE;

    // Act.
    await searchBoxElement.updateComplete;

    // Assert.
    const root = getShadowRoot(ConnectedSearchBox.tagName);
    const autocompleteDiv = root.querySelector(
      ".autocomplete-background"
    ) as HTMLElement;

    // It should have rendered the menu.
    const buttons = autocompleteDiv.querySelectorAll("md-filled-tonal-button");
    expect(buttons).toHaveLength(3);
    expect(buttons[0].innerHTML).toEqual("before");
    expect(buttons[1].innerHTML).toEqual("date");
    expect(buttons[2].innerHTML).toEqual("after");
  });

  it("renders the platform autocomplete menu", async () => {
    // Arrange.
    // Show the menu.
    searchBoxElement.autocompleteMenu = AutocompleteMenu.PLATFORM;

    // Act.
    await searchBoxElement.updateComplete;

    // Assert.
    const root = getShadowRoot(ConnectedSearchBox.tagName);
    const autocompleteDiv = root.querySelector(
      ".autocomplete-background"
    ) as HTMLElement;

    // It should have rendered the menu.
    const buttons = autocompleteDiv.querySelectorAll("md-filled-tonal-button");
    expect(buttons).toHaveLength(2);
    expect(buttons[0].innerHTML).toEqual("ground");
    expect(buttons[1].innerHTML).toEqual("aerial");
  });

  it("updates the value in the search box when the property changes", async () => {
    // Act.
    // Set the text property.
    searchBoxElement.searchString = faker.lorem.words();
    await searchBoxElement.updateComplete;

    // Assert.
    // It should have set the text in the actual text box.
    const root = getShadowRoot(ConnectedSearchBox.tagName);
    const textField = root.querySelector("#search") as HTMLInputElement;
    expect(textField.value).toEqual(searchBoxElement.searchString);
  });

  it("fires an event when the user types something", async () => {
    // Arrange.
    // Listen for the event.
    const searchStringChangedEventHandler = jest.fn();
    searchBoxElement.addEventListener(
      ConnectedSearchBox.SEARCH_STRING_CHANGED_EVENT_NAME,
      searchStringChangedEventHandler
    );

    // Add some text to the search box.
    const root = getShadowRoot(ConnectedSearchBox.tagName);
    const textField = root.querySelector("#search") as HTMLInputElement;
    textField.value = faker.lorem.words();

    // Act.
    // Make it look like the user typed something.
    textField.dispatchEvent(new InputEvent("input", {}));
    await searchBoxElement.updateComplete;

    // Assert.
    // It should have received the event.
    expect(searchStringChangedEventHandler).toBeCalledTimes(1);
    // It should have gotten the current search string.
    const event = searchStringChangedEventHandler.mock.calls[0][0];
    expect(event.detail).toEqual(textField.value);
  });

  it("fires an event when the user hits enter", async () => {
    // Arrange.
    // Listen for the events.
    const searchBeginHandler = jest.fn();
    searchBoxElement.addEventListener(
      ConnectedSearchBox.SEARCH_STARTED_EVENT_NAME,
      searchBeginHandler
    );

    const clearHandler = jest.fn();
    searchBoxElement.addEventListener(
      ConnectedSearchBox.HIDE_AUTOCOMPLETE_EVENT_NAME,
      clearHandler
    );

    // Add some text to the search box.
    const root = getShadowRoot(ConnectedSearchBox.tagName);
    const textField = root.querySelector("#search") as HTMLInputElement;
    textField.value = faker.lorem.words();

    // Act.
    // Make it look like the user hit enter.
    textField.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await searchBoxElement.updateComplete;

    // Assert.
    // It should have received the events.
    expect(searchBeginHandler).toBeCalledTimes(1);
    expect(clearHandler).toBeCalledTimes(1);
    // It should have gotten the current search string.
    const event = searchBeginHandler.mock.calls[0][0];
    expect(event.detail).toEqual(textField.value);

    // It should not be showing the autocomplete dropdown.
    expect(root.querySelector("md-list")).toBeNull();
  });

  it("does not start a search if the user presses other keys", () => {
    // Arrange.
    // Listen for the events.
    const searchBeginHandler = jest.fn();
    searchBoxElement.addEventListener(
      ConnectedSearchBox.SEARCH_STARTED_EVENT_NAME,
      searchBeginHandler
    );

    const clearHandler = jest.fn();
    searchBoxElement.addEventListener(
      ConnectedSearchBox.HIDE_AUTOCOMPLETE_EVENT_NAME,
      clearHandler
    );

    // Act.
    const root = getShadowRoot(ConnectedSearchBox.tagName);
    const textField = root.querySelector("#search") as HTMLInputElement;
    // Make it look like the user hit a key.
    textField.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));

    // Assert.
    // It should not have fired any events.
    expect(searchBeginHandler).not.toBeCalled();
    expect(clearHandler).not.toBeCalled();
  });

  describe("suggestion keyboard navigation", () => {
    let field: MdFilledTextField;
    const started = jest.fn();
    const hidden = jest.fn();

    const press = (key: string, options: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        composed: true,
        cancelable: true,
        ...options,
      });
      field.dispatchEvent(event);
      return event.defaultPrevented;
    };

    beforeEach(async () => {
      searchBoxElement.searchString = "date:2023-05-19 duc";
      searchBoxElement.autocompleteSuggestions = ["duck", "...ducks..."];
      await searchBoxElement.updateComplete;
      field = getShadowRoot(ConnectedSearchBox.tagName).querySelector(
        "#search"
      ) as MdFilledTextField;
      searchBoxElement.addEventListener(
        ConnectedSearchBox.SEARCH_STARTED_EVENT_NAME,
        started
      );
      searchBoxElement.addEventListener(
        ConnectedSearchBox.HIDE_AUTOCOMPLETE_EVENT_NAME,
        hidden
      );
    });

    it("cycles through suggestions without editing the query until Enter", async () => {
      const root = getShadowRoot(ConnectedSearchBox.tagName);
      const query = field.value;
      mockCompleteSearch.mockReturnValue("date:2023-05-19 ducks");
      field.focus();

      for (const [key, expected] of [
        ["ArrowUp", "...ducks..."],
        ["ArrowDown", "duck"],
        ["ArrowDown", "...ducks..."],
      ]) {
        expect(press(key)).toBe(true);
        await searchBoxElement.updateComplete;
        expect(
          root.querySelector("md-list-item.active")?.textContent
        ).toContain(expected);
        expect(root.querySelector('[role="status"]')?.textContent).toBe(
          expected
        );
        expect(root.activeElement).toBe(field);
        expect(field.value).toBe(query);
        expect(started).not.toHaveBeenCalled();
      }

      press("Enter");
      press("Enter", { repeat: true });
      expect(mockCompleteSearch).toHaveBeenCalledWith(query, "ducks");
      expect(started).toHaveBeenCalledTimes(1);
      expect(started.mock.calls[0][0].detail).toBe("date:2023-05-19 ducks");
      expect(hidden).toHaveBeenCalledTimes(1);
    });

    it("dismisses suggestions on Escape without starting a search", async () => {
      press("ArrowDown");
      await searchBoxElement.updateComplete;
      press("Escape");
      expect(hidden).toHaveBeenCalledTimes(1);
      expect(started).not.toHaveBeenCalled();
      expect(field.value).toBe(searchBoxElement.searchString);
    });

    it("drops the selection when suggestions are replaced", async () => {
      press("ArrowDown");
      await searchBoxElement.updateComplete;
      searchBoxElement.autocompleteSuggestions = ["duckling"];
      await searchBoxElement.updateComplete;
      press("Enter");
      expect(mockCompleteSearch).not.toHaveBeenCalled();
      expect(started.mock.calls[0][0].detail).toBe(field.value);
    });

    it("leaves editing and composition keys alone", async () => {
      expect(press("ArrowUp", { shiftKey: true })).toBe(false);
      expect(press("ArrowDown", { isComposing: true })).toBe(false);
      press("Enter", { isComposing: true });
      expect(started).not.toHaveBeenCalled();

      searchBoxElement.autocompleteSuggestions = [];
      searchBoxElement.autocompleteMenu = AutocompleteMenu.DATE;
      await searchBoxElement.updateComplete;
      expect(press("ArrowDown")).toBe(false);
    });
  });

  each([
    ["with ellipses", "..."],
    ["without ellipses", ""],
  ]).it(
    "starts a search when we click on a suggestion %s",
    async (_, padding: string) => {
      // Arrange.
      // Add some suggestions.
      const firstSuggestion = faker.lorem.words();
      const paddedFirstSuggestion = `${padding}${firstSuggestion}${padding}`;
      searchBoxElement.autocompleteSuggestions = [
        paddedFirstSuggestion,
        faker.lorem.words(),
      ];
      searchBoxElement.autocompleteMenu = AutocompleteMenu.NONE;
      await searchBoxElement.updateComplete;

      // Set an existing search string.
      const root = getShadowRoot(ConnectedSearchBox.tagName);
      const searchBox = root.querySelector("#search") as MdFilledTextField;
      const initialSearchString = faker.lorem.words();
      searchBox.value = initialSearchString;

      // Make it look like the search completion works.
      const completedSearch = faker.lorem.words();
      mockCompleteSearch.mockReturnValue(completedSearch);

      // Listen for the search events.
      const searchStartedEventListener = jest.fn();
      const clearedAutocompleteEventListener = jest.fn();
      searchBoxElement.addEventListener(
        ConnectedSearchBox.SEARCH_STARTED_EVENT_NAME,
        searchStartedEventListener
      );
      searchBoxElement.addEventListener(
        ConnectedSearchBox.HIDE_AUTOCOMPLETE_EVENT_NAME,
        clearedAutocompleteEventListener
      );

      // Act.
      // Simulate a click on the suggestion.
      const suggestionListElement = root.querySelector(
        "md-list"
      ) as HTMLElement;
      const listElements =
        suggestionListElement.querySelectorAll("md-list-item");

      expect(listElements).toHaveLength(2);
      listElements[0].dispatchEvent(new MouseEvent("click", {}));

      // It should have started the search.
      expect(searchStartedEventListener).toBeCalledTimes(1);
      expect(clearedAutocompleteEventListener).toBeCalledTimes(1);

      // It should have used the correct search string.
      expect(mockCompleteSearch).toBeCalledWith(
        initialSearchString,
        firstSuggestion
      );
      expect(searchBox.value).toEqual(completedSearch);
    }
  );

  it("clears any text when we click the clear button", async () => {
    // Arrange.
    // Listen for the events.
    const clearHandler = jest.fn();
    searchBoxElement.addEventListener(
      ConnectedSearchBox.CLEAR_SEARCH_STRING_EVENT_NAME,
      clearHandler
    );

    // Add some text to the search box.
    const root = getShadowRoot(ConnectedSearchBox.tagName);
    const textField = root.querySelector("#search") as HTMLInputElement;
    textField.value = faker.lorem.words();
    // Force it to show the clear button.
    searchBoxElement.showClear = true;

    // Do a preliminary render to make sure the clear button shows.
    await searchBoxElement.updateComplete;

    // Act.
    // Simulate a click on the clear button.
    const clearButton = root.querySelector("#clear_button") as HTMLElement;
    clearButton.dispatchEvent(new Event("click", {}));
    await searchBoxElement.updateComplete;

    // Assert.
    // It should have dispatched the clear event.
    expect(clearHandler).toBeCalledTimes(1);
  });

  each([
    ["before", 0, "before"],
    ["date", 1, "date"],
    ["after", 2, "after"],
  ]).it(
    "goes through the date selection workflow when we click the %s button",
    async (_, buttonIndex: number, directive: string) => {
      // Arrange.
      // Show the date menu.
      searchBoxElement.autocompleteMenu = AutocompleteMenu.DATE;
      await searchBoxElement.updateComplete;

      // Find the button.
      const root = getShadowRoot(ConnectedSearchBox.tagName);
      const autocompleteDiv = root.querySelector(
        ".autocomplete-background"
      ) as HTMLElement;
      const button = autocompleteDiv.querySelectorAll("md-filled-tonal-button")[
        buttonIndex
      ];

      // Add a listener for the event signaling that the search string has
      // changed.
      const searchStringChangedListener = jest.fn();
      searchBoxElement.addEventListener(
        ConnectedSearchBox.SEARCH_STRING_CHANGED_EVENT_NAME,
        searchStringChangedListener
      );

      // Set a value for the date picker.
      const selectedDate = faker.date.past().toISOString();
      const datePicker = root.querySelector("#date_picker") as AppDatePicker;
      datePicker.value = selectedDate;

      // Find the date picker dialog button.
      const datePickerDialog = root.querySelector(
        "#date_picker_dialog"
      ) as MdDialog;
      const dialogCloseButton =
        datePickerDialog.querySelectorAll("md-filled-button")[0];

      // Make it look like completing the token works.
      const searchBox = root.querySelector("#search") as MdFilledTextField;
      const initialSearchString = faker.lorem.words();
      const completedSearchString = faker.lorem.words();
      searchBox.value = initialSearchString;
      mockCompleteToken.mockReturnValue(completedSearchString);

      // Act.
      // Simulate a click on the button.
      button.dispatchEvent(new MouseEvent("click", {}));
      await searchBoxElement.updateComplete;
      // Simulate a click on the dialog OK button.
      dialogCloseButton.dispatchEvent(new MouseEvent("click", {}));
      await searchBoxElement.updateComplete;

      // Assert.
      // It should have fired the event.
      expect(searchStringChangedListener).toBeCalledTimes(1);

      // It should have added the proper directive to the search string.
      expect(searchBox.value).toEqual(completedSearchString);
      expect(mockCompleteToken).toBeCalledWith(
        initialSearchString,
        `${directive}:${selectedDate}`
      );
    }
  );

  each([
    ["ground", 0, "ground"],
    ["aerial", 1, "aerial"],
  ]).it(
    "adds a platform directive when we click the %s button",
    async (_, buttonIndex: number, condition: string) => {
      // Arrange.
      // Show the platform menu.
      searchBoxElement.autocompleteMenu = AutocompleteMenu.PLATFORM;
      await searchBoxElement.updateComplete;

      // Find the button.
      const root = getShadowRoot(ConnectedSearchBox.tagName);
      const autocompleteDiv = root.querySelector(
        ".autocomplete-background"
      ) as HTMLElement;
      const button = autocompleteDiv.querySelectorAll("md-filled-tonal-button")[
        buttonIndex
      ];

      // Add a listener for the event signaling that the search string has
      // changed.
      const searchStringChangedListener = jest.fn();
      searchBoxElement.addEventListener(
        ConnectedSearchBox.SEARCH_STRING_CHANGED_EVENT_NAME,
        searchStringChangedListener
      );

      // Make it look like completing the token works.
      const searchBox = root.querySelector("#search") as MdFilledTextField;
      const initialSearchString = faker.lorem.words();
      const completedSearchString = faker.lorem.words();
      searchBox.value = initialSearchString;
      mockCompleteToken.mockReturnValue(completedSearchString);

      // Act.
      // Simulate a click on the button.
      button.dispatchEvent(new MouseEvent("click", {}));

      // Assert.
      // It should have fired the event.
      expect(searchStringChangedListener).toBeCalledTimes(1);

      // It should have added the proper directive to the search string.
      expect(searchBox.value).toEqual(completedSearchString);
      expect(mockCompleteToken).toBeCalledWith(
        initialSearchString,
        `platform:${condition}`
      );
    }
  );

  each([
    ["search request is running", RequestState.LOADING, faker.lorem.words()],
    ["search request is finished", RequestState.SUCCEEDED, faker.lorem.words()],
    ["search string is empty", RequestState.SUCCEEDED, ""],
  ]).it(
    "updates the properties from the Redux state when the %s",
    (_, queryState: RequestState, searchString: string) => {
      // Arrange.
      // Create a fake state.
      const state = fakeState();
      const searchState = state.imageView.search;
      searchState.autocompleteSuggestions = fakeSuggestions();
      searchState.queryState = queryState;
      searchState.searchString = searchString;

      // Act.
      searchBoxElement.stateChanged(state);

      // Assert.
      // It should have gotten the correct updates.
      expect(searchBoxElement.autocompleteSuggestions).toEqual(
        searchState.autocompleteSuggestions.textCompletions
      );
      expect(searchBoxElement.autocompleteMenu).toEqual(
        searchState.autocompleteSuggestions.menu
      );

      expect(searchBoxElement.showProgress).toEqual(
        queryState == RequestState.LOADING
      );

      expect(searchBoxElement.searchString).toEqual(searchString);

      expect(searchBoxElement.showClear).toEqual(searchString.length > 0);
    }
  );

  each([
    ["too short", "ab"],
    ["long enough", "search string"],
  ]).it(
    `maps the correct actions to the ${ConnectedSearchBox.SEARCH_STRING_CHANGED_EVENT_NAME} event when the search string is %s`,
    (_, searchString: string) => {
      // Act.
      const eventMap = searchBoxElement.mapEvents();

      // Assert.
      // It should have a mapping for the proper events.
      expect(eventMap).toHaveProperty(
        ConnectedSearchBox.SEARCH_STRING_CHANGED_EVENT_NAME
      );

      // This should fire the appropriate action creator.
      const testEvent = new CustomEvent(
        ConnectedSearchBox.SEARCH_STRING_CHANGED_EVENT_NAME,
        { detail: searchString }
      );
      eventMap[ConnectedSearchBox.SEARCH_STRING_CHANGED_EVENT_NAME](testEvent);

      if (searchString.length < 3) {
        // It should not be showing autocomplete.
        expect(mockSetSearchString).toBeCalledWith({
          searchString: searchString,
          clearAutocomplete: true,
        });
      } else {
        // It should be showing autocomplete.
        expect(mockThunkDoAutocomplete).toBeCalledWith({
          searchString: searchString,
          numSuggestions: expect.anything(),
        });
      }
    }
  );

  it(`maps the correct actions to the ${ConnectedSearchBox.SEARCH_STARTED_EVENT_NAME} event`, () => {
    // Act.
    const eventMap = searchBoxElement.mapEvents();

    // Assert.
    // It should have a mapping for the proper events.
    expect(eventMap).toHaveProperty(
      ConnectedSearchBox.SEARCH_STARTED_EVENT_NAME
    );

    // This should fire the appropriate action creator.
    const searchString = faker.lorem.words();
    const testEvent = new CustomEvent(
      ConnectedSearchBox.SEARCH_STARTED_EVENT_NAME,
      { detail: searchString }
    );
    eventMap[ConnectedSearchBox.SEARCH_STARTED_EVENT_NAME](testEvent);

    expect(mockThunkTextSearch).toBeCalledWith(testEvent.detail);
  });

  it(`maps the correct actions to the ${ConnectedSearchBox.HIDE_AUTOCOMPLETE_EVENT_NAME} event`, () => {
    // Act.
    const eventMap = searchBoxElement.mapEvents();

    // Assert.
    // It should have a mapping for the proper events.
    expect(eventMap).toHaveProperty(
      ConnectedSearchBox.HIDE_AUTOCOMPLETE_EVENT_NAME
    );

    // This should fire the appropriate action creator.
    const testEvent = new CustomEvent(
      ConnectedSearchBox.HIDE_AUTOCOMPLETE_EVENT_NAME
    );
    eventMap[ConnectedSearchBox.HIDE_AUTOCOMPLETE_EVENT_NAME](testEvent);

    expect(mockSetSearchString).toBeCalledTimes(1);
    expect(mockSetSearchString).toBeCalledWith({ clearAutocomplete: true });
  });

  it(`maps the correct actions to the ${ConnectedSearchBox.CLEAR_SEARCH_STRING_EVENT_NAME} event`, () => {
    // Act.
    const eventMap = searchBoxElement.mapEvents();

    // Assert.
    // It should have a mapping for the proper events.
    expect(eventMap).toHaveProperty(
      ConnectedSearchBox.CLEAR_SEARCH_STRING_EVENT_NAME
    );

    // This should fire the appropriate action creator.
    const testEvent = new CustomEvent(
      ConnectedSearchBox.CLEAR_SEARCH_STRING_EVENT_NAME
    );
    eventMap[ConnectedSearchBox.CLEAR_SEARCH_STRING_EVENT_NAME](testEvent);

    expect(mockSetSearchString).toBeCalledTimes(1);
    expect(mockSetSearchString).toBeCalledWith({
      searchString: "",
      clearAutocomplete: true,
    });
  });
});
