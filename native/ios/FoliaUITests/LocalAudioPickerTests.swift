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

        // The system sheet is visible in Folia, but modern iOS exposes its controls
        // through the separate DocumentManager UI process, not Folia's AX tree.
        // See Chromium's iOS file_upload_panel_egtest.mm.
        let documents = XCUIApplication(bundleIdentifier: "com.apple.DocumentManagerUICore.Service")
        XCTAssertTrue(documents.wait(for: .runningForeground, timeout: 20), "The system document picker did not appear")

        // Files exposes the selectable document as a cell. Browse may restore
        // the app folder directly, so don't assume it opens the Locations list.
        let file = documents.cells.matching(NSPredicate(format: "label BEGINSWITH %@ OR identifier BEGINSWITH %@", "FoliaSmoke", "FoliaSmoke")).firstMatch
        if !file.waitForExistence(timeout: 3) {
            let browse = documents.buttons["Browse"].firstMatch
            XCTAssertTrue(browse.waitForExistence(timeout: 8))
            browse.tap()
            if browse.exists && browse.isHittable && !documents.cells["On My iPhone"].exists && !file.exists { browse.tap() }
            if !file.waitForExistence(timeout: 5) {
                let location = documents.cells["On My iPhone"].firstMatch
                if location.exists { location.tap() }
                let folder = documents.cells.containing(.staticText, identifier: "Folia").firstMatch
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
        XCTAssertTrue(documents.wait(for: .runningForeground, timeout: 15))
        let cancel = documents.buttons["Cancel"].firstMatch
        if !cancel.waitForExistence(timeout: 2) {
            let browse = documents.buttons["Browse"].firstMatch
            for _ in 0..<2 where !cancel.exists && browse.exists && browse.isHittable { browse.tap() }
        }
        XCTAssertTrue(cancel.waitForExistence(timeout: 5))
        cancel.tap()
        XCTAssertTrue(track.waitForExistence(timeout: 5))
        XCTAssertEqual(track.label, "FoliaSmoke.wav")
    }
}
