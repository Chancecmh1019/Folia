import XCTest

final class LocalAudioPickerTests: XCTestCase {
    @MainActor
    func testSelectPlayAndPauseFromFiles() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let picker = app.buttons["pick-audio"]
        XCTAssertTrue(picker.waitForExistence(timeout: 15))
        picker.tap()

        // Files exposes the selectable document as a cell. Browse may restore
        // the app folder directly, so don't assume it opens the Locations list.
        let file = app.cells["FoliaSmoke, wav"].firstMatch
        if !file.waitForExistence(timeout: 3) {
            let browse = app.buttons["Browse"].firstMatch
            XCTAssertTrue(browse.waitForExistence(timeout: 8))
            browse.tap()
            if !file.waitForExistence(timeout: 5) {
                let location = app.cells["On My iPhone"].firstMatch
                if location.exists { location.tap() }
                let folder = app.cells.containing(.staticText, identifier: "Folia").firstMatch
                XCTAssertTrue(folder.waitForExistence(timeout: 8), "Files did not show the Folia fixture folder")
                folder.tap()
            }
        }
        XCTAssertTrue(file.waitForExistence(timeout: 8), "Files did not expose the generated WAV")
        file.tap()

        let track = app.staticTexts["track-name"]
        XCTAssertTrue(track.waitForExistence(timeout: 8))
        XCTAssertEqual(track.label, "FoliaSmoke.wav")
        let toggle = app.buttons["playback-toggle"]
        let clock = app.staticTexts["playback-clock"]
        XCTAssertEqual(clock.label, "0:00 / 0:20")
        toggle.tap()
        let advanced = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label != %@", "0:00 / 0:20"), object: clock)
        wait(for: [advanced], timeout: 8)
        toggle.tap()
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "identifier == %@ AND label == %@", "playback-toggle", "Play")).firstMatch.waitForExistence(timeout: 5))

        picker.tap()
        let cancel = app.buttons["Cancel"].firstMatch
        XCTAssertTrue(cancel.waitForExistence(timeout: 5))
        cancel.tap()
        XCTAssertTrue(track.waitForExistence(timeout: 5))
        XCTAssertEqual(track.label, "FoliaSmoke.wav")
    }
}
