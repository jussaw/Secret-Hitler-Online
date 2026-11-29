package server;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
 * {@code GET /api/stats/discord}: every Discord player's username, ID and picture by player number
 * for a signed-in request, an empty list for a signed-out one, never cached; 503 before recording
 * starts and while the database fails. {@code /api/stats/games} still holds no Discord detail.
 */
public class DiscordPlayersRouteTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ROWAN = "80351110224678912";
    private static final String BO = "222";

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
        // Seats in order: Rowan (player 1), the test account (2), Bo (3).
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

    /** The answer's players, checked as the two Discord players by number. */
    private static void assertBothDiscordPlayers(HttpResponse<String> response) throws Exception {
        assertEquals(200, response.statusCode());
        assertNoStore(response);
        JsonNode list = JSON.readTree(response.body()).get("players");
        assertEquals(2, list.size());
        assertEquals(1, list.get(0).get("number").asInt());
        assertEquals(ROWAN, list.get(0).get("id").asText());
        assertEquals("rowan.d", list.get(0).get("username").asText());
        assertEquals("https://cdn.discordapp.com/avatars/" + ROWAN + "/a1b2c3.png?size=64",
                list.get(0).get("avatarUrl").asText());
        assertEquals(3, list.get(1).get("number").asInt());
        assertEquals(BO, list.get(1).get("id").asText());
        assertEquals("bo_b", list.get(1).get("username").asText());
        assertEquals("https://cdn.discordapp.com/embed/avatars/" + ((Long.parseLong(BO) >>> 22) % 6) + ".png",
                list.get(1).get("avatarUrl").asText());
    }

    @Test
    public void aSignedInRequestGetsEveryDiscordPlayer() throws Exception {
        HttpResponse<String> response = discord("session=" + rowanSession);
        assertBothDiscordPlayers(response);
        assertEquals("application/json", response.headers().firstValue("Content-Type").orElse(""));
    }

    @Test
    public void anAccountWithNoNameYetAndATestAccountGetItToo() throws Exception {
        assertBothDiscordPlayers(discord("session=" + boSession));
        assertBothDiscordPlayers(discord("session=" + players.session("Ann")));
    }

    @Test
    public void aSignedOutRequestGetsAnEmptyList() throws Exception {
        players.store().deleteSession(players.signInAgain("Ann"));
        String signedOut = "session=" + players.session("Ann");
        for (String cookie : new String[] { null, "session=", "session=junk", signedOut }) {
            HttpResponse<String> response = discord(cookie);
            assertEquals(String.valueOf(cookie), 200, response.statusCode());
            assertEquals(String.valueOf(cookie), DiscordPlayers.SIGNED_OUT, response.body());
            assertNoStore(response);
        }
    }

    @Test
    public void anExpiredSessionIsSignedOut() throws Exception {
        players.passTime(AccountStore.SESSION_MS + 1);
        HttpResponse<String> response = discord("session=" + rowanSession);
        assertEquals(200, response.statusCode());
        assertEquals(DiscordPlayers.SIGNED_OUT, response.body());
    }

    @Test
    public void beforeRecordingStartsItIsUnavailable() throws Exception {
        SecretHitlerServer.stopRecording();
        HttpResponse<String> response = discord("session=" + rowanSession);
        assertEquals(503, response.statusCode());
        assertEquals(StatsRoutes.UNAVAILABLE, response.body());
        assertNoStore(response);
        SecretHitlerServer.startRecording(store); // for stopServer
    }

    @Test
    public void aFailingDatabaseIsUnavailable() throws Exception {
        try (TestStore failing = new TestStore()) {
            SecretHitlerServer.stopRecording();
            SecretHitlerServer.startRecording(failing);
            failing.failing = true;
            HttpResponse<String> response = discord("session=" + rowanSession);
            assertEquals(503, response.statusCode());
            assertEquals(StatsRoutes.UNAVAILABLE, response.body());
            assertNoStore(response);
            List<ch.qos.logback.classic.spi.ILoggingEvent> log = ServerLog.during(() -> {
                try {
                    discord("session=" + rowanSession);
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            });
            assertFalse("the failure is logged", log.isEmpty());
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
