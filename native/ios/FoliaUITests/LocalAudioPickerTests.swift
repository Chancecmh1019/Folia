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

    @MainActor
    func testSavePlaylistAndReopenAfterRelaunch() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let save = app.buttons["replace-saved-playlist"]
        makeVisible(save, in: app)
        save.tap()
        let confirm = app.buttons["Choose audio files"].firstMatch
        XCTAssertTrue(confirm.waitForExistence(timeout: 8))
        app.buttons["cancel-playlist-import"].tap()
        makeVisible(save, in: app)
        XCTAssertFalse(app.cells["FoliaSmoke, wav"].exists, "Cancelling must not open Files")
        save.tap()
        XCTAssertTrue(confirm.waitForExistence(timeout: 8))
        confirm.tap()
        let file = app.cells["FoliaSmoke, wav"].firstMatch
        if !file.waitForExistence(timeout: 3) {
            let browse = app.buttons["Browse"].firstMatch
            XCTAssertTrue(browse.waitForExistence(timeout: 8))
            browse.tap()
            if !file.waitForExistence(timeout: 5) {
                let location = app.cells["On My iPhone"].firstMatch
                if location.exists { location.tap() }
                let folder = app.cells.containing(.staticText, identifier: "Folia").firstMatch
                XCTAssertTrue(folder.waitForExistence(timeout: 8))
                folder.tap()
            }
        }
        XCTAssertTrue(file.waitForExistence(timeout: 8))
        file.tap()
        let notice = app.staticTexts["saved-playlist-notice"]
        if !notice.waitForExistence(timeout: 2) {
            let openFiles = app.buttons["Open"].firstMatch
            XCTAssertTrue(openFiles.waitForExistence(timeout: 8), "Files did not expose a selection confirmation")
            openFiles.tap()
        }
        makeVisible(notice, in: app)
        XCTAssertEqual(notice.label, "Local playlist saved on this device.")
        app.terminate()
        app.launch()

        let reopen = app.buttons["open-saved-playlist"]
        makeVisible(reopen, in: app)
        reopen.tap()
        let track = app.staticTexts["track-name"]
        makeVisible(track, in: app, towardTop: true)
        XCTAssertEqual(track.label, "FoliaSmoke.wav")
        let toggle = app.buttons["playback-toggle"]
        let clock = app.staticTexts["playback-clock"]
        XCTAssertEqual(clock.label, "0:00 / 0:20")
        toggle.tap()
        let advanced = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label != %@", "0:00 / 0:20"),
                                                object: clock)
        wait(for: [advanced], timeout: 8)
        toggle.tap()

        let clear = app.buttons["clear-saved-playlist"]
        makeVisible(clear, in: app)
        clear.tap()
        let confirmClear = app.buttons["Clear playlist"].firstMatch
        XCTAssertTrue(confirmClear.waitForExistence(timeout: 8))
        confirmClear.tap()
        makeVisible(notice, in: app)
        XCTAssertEqual(notice.label, "Saved playlist cleared.")
        app.terminate()
        app.launch()
        makeVisible(reopen, in: app)
        reopen.tap()
        makeVisible(notice, in: app)
        XCTAssertEqual(notice.label, "There is no saved local playlist yet.")
        XCTAssertFalse(track.exists)
    }

    @MainActor
    func testReleaseNotesMatchInstalledVersion() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let footer = app.staticTexts["installed-version"]
        makeVisible(footer, in: app)
        let installed = footer.label
        XCTAssertTrue(installed.hasPrefix("Folia "))
        let version = String(installed.dropFirst("Folia ".count))
        let entry = app.buttons["version-updates"]
        makeVisible(entry, in: app)
        entry.tap()

        let heading = app.staticTexts["version-notes-installed"]
        XCTAssertTrue(heading.waitForExistence(timeout: 8))
        XCTAssertEqual(heading.label, "v\(version)")
        if version == "0.0.1" {
            let item = app.staticTexts["version-notes-topic-3"]
            makeVisible(item, in: app)
            XCTAssertEqual(item.label.lowercased(), "authorized navidrome libraries")
        } else {
            XCTAssertTrue(app.staticTexts["No release notes are bundled for this installed version."].exists)
        }
        app.buttons["Close"].tap()
        XCTAssertTrue(entry.waitForExistence(timeout: 5))
    }

    @MainActor
    private func makeVisible(_ element: XCUIElement, in app: XCUIApplication, towardTop: Bool = false) {
        for _ in 0..<4 {
            if element.waitForExistence(timeout: 2), element.isHittable { return }
            if towardTop { app.swipeDown() } else { app.swipeUp() }
        }
        XCTAssertTrue(element.exists && element.isHittable)
    }
}
