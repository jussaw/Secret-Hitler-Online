package server;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import ch.qos.logback.classic.spi.ILoggingEvent;
import io.javalin.Javalin;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import org.junit.After;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import server.accounts.AccountStore;
import server.stats.DiscordPlayers;
import server.stats.GameRecord;
import server.stats.GameStore;
import server.stats.StatsRoutes;
import server.stats.TestRecords;
import server.stats.TestStore;

/**
 * {@code GET /api/stats/discord}: every Discord player's username, ID and pictures by player number
 * for a signed-in request, which sets the session's cookie again; an empty list for a signed-out
 * one; never stored; 503 before recording starts and while the database fails.
 * {@code /api/stats/games} still holds no Discord detail.
 */
public class DiscordPlayersRouteTest {
    private static final String ROWAN = "80351110224678912";
    private static final String BO = "222";
    /** Rowan (player 1) and Bo (player 3), the test account between them (player 2) left out. */
    private static final String BOTH = "{\"players\":["
            + "{\"number\":1,\"id\":\"" + ROWAN + "\",\"username\":\"rowan.d\","
            + "\"avatarUrl\":\"https://cdn.discordapp.com/avatars/" + ROWAN + "/a1b2c3.png?size=64\","
            + "\"defaultAvatarUrl\":\"https://cdn.discordapp.com/embed/avatars/5.png\"},"
            + "{\"number\":3,\"id\":\"" + BO + "\",\"username\":\"bo_b\","
            + "\"avatarUrl\":\"https://cdn.discordapp.com/embed/avatars/0.png\","
            + "\"defaultAvatarUrl\":\"https://cdn.discordapp.com/embed/avatars/0.png\"}]}";

    @Rule
    public final SignedInPlayers players = new SignedInPlayers();

    private GameStore store;
    private Javalin app;
    private int port;
    private String rowanSession;
    private String boSession;

    @Before
    public void startServer() {
        AccountStore accounts = players.store();
        accounts.upsertDiscordAccount(ROWAN, "rowan.d", "a1b2c3");
        accounts.setUsername(ROWAN, "Rowan");
        rowanSession = accounts.createSession(ROWAN);
        accounts.upsertDiscordAccount(BO, "bo_b", null); // no name chosen yet
        boSession = accounts.createSession(BO);
        players.session("Ann"); // the test account test-Ann
        store = GameStore.open(null);
        store.save(TestRecords.record("g1", 1_000_000L, GameRecord.LIBERAL_POLICIES,
                TestRecords.seats(ROWAN, SignedInPlayers.account("Ann"), BO)));
        SecretHitlerServer.startRecording(store);
        app = ServerTesting.startOnLoopback(SecretHitlerServer.createApp());
        port = app.port();
    }

    @After
    public void stopServer() {
        app.stop();
        SecretHitlerServer.stopRecording();
        store.close();
    }

    private HttpResponse<String> get(String path, String cookie) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path));
        if (cookie != null) {
            request.header("Cookie", cookie);
        }
        return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> discord(String cookie) throws Exception {
        return get("/api/stats/discord", cookie);
    }

    private static void assertNoStore(HttpResponse<String> response) {
        assertEquals("no-store", response.headers().firstValue("Cache-Control").orElse(null));
    }

    private static void assertAnswer(String cookie, int status, String body, HttpResponse<String> response) {
        assertEquals(cookie, status, response.statusCode());
        assertEquals(cookie, body, response.body());
        assertNoStore(response);
    }

    @Test
    public void aSignedInRequestGetsEveryDiscordPlayer() throws Exception {
        HttpResponse<String> response = discord("session=" + rowanSession);
        assertAnswer("Rowan", 200, BOTH, response);
        assertEquals("application/json", response.headers().firstValue("Content-Type").orElse(""));
    }

    @Test
    public void anAccountWithNoNameYetAndATestAccountGetItToo() throws Exception {
        assertAnswer("Bo", 200, BOTH, discord("session=" + boSession));
        assertAnswer("Ann", 200, BOTH, discord("session=" + players.session("Ann")));
    }

    @Test
    public void aSignedInRequestSetsTheCookieAgain() throws Exception {
        List<String> cookies = discord("session=" + rowanSession).headers().allValues("Set-Cookie");
        assertTrue(cookies.toString(), cookies.stream().anyMatch(c -> c.startsWith("session=" + rowanSession + ";")));
        assertTrue(cookies.toString(), cookies.stream().anyMatch(c -> c.contains("HttpOnly")));
    }

    @Test
    public void aSignedOutRequestGetsAnEmptyList() throws Exception {
        players.store().deleteSession(players.signInAgain("Ann"));
        String signedOut = "session=" + players.session("Ann");
        for (String cookie : new String[] { null, "session=", "session=junk", signedOut }) {
            HttpResponse<String> response = discord(cookie);
            assertAnswer(String.valueOf(cookie), 200, DiscordPlayers.SIGNED_OUT, response);
            assertTrue(String.valueOf(cookie), response.headers().allValues("Set-Cookie").isEmpty());
        }
    }

    @Test
    public void anExpiredSessionIsSignedOut() throws Exception {
        players.passTime(AccountStore.SESSION_MS + 1);
        assertAnswer("expired", 200, DiscordPlayers.SIGNED_OUT, discord("session=" + rowanSession));
    }

    @Test
    public void beforeRecordingStartsItIsUnavailable() throws Exception {
        SecretHitlerServer.stopRecording();
        try {
            assertAnswer("before", 503, StatsRoutes.UNAVAILABLE, discord("session=" + rowanSession));
        } finally {
            SecretHitlerServer.startRecording(store);
        }
    }

    @Test
    public void aFailingDatabaseIsUnavailable() throws Exception {
        try (TestStore failing = new TestStore()) {
            SecretHitlerServer.stopRecording();
            SecretHitlerServer.startRecording(failing);
            failing.failing = true;
            List<ILoggingEvent> log = ServerLog.during(DiscordPlayers.class, () -> {
                try {
                    assertAnswer("failing", 503, StatsRoutes.UNAVAILABLE, discord("session=" + rowanSession));
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            });
            assertTrue("the failure is logged",
                    log.stream().anyMatch(e -> e.getFormattedMessage().equals("Could not build the Discord players.")));
        } finally {
            SecretHitlerServer.stopRecording();
            SecretHitlerServer.startRecording(store);
        }
    }

    @Test
    public void theGamesResponseHoldsNoDiscordDetailSignedIn() throws Exception {
        HttpResponse<String> response = get("/api/stats/games", "session=" + rowanSession);
        assertEquals(200, response.statusCode());
        assertFalse(response.body().contains("rowan.d"));
        assertFalse(response.body().contains(ROWAN));
        assertFalse(response.body().contains("cdn.discordapp.com"));
    }
}
