// Optional LabAPI host for native DisplayKit layers. Each export owns its
// viewers and hooks so two animations can coexist in the same plugin.
(() => {
  'use strict';
  const DK = globalThis.DK;
  const triggers = { join: 'Join', spawn: 'Spawn', round: 'Round' };

  const reserved = new Set([
    'Play', 'Stop', 'StopAll', 'Tick', 'OnLeft', 'Active', 'Player', 'PlayerEvents', 'ServerEvents',
    'StaticUnityMethods', 'Time', 'LabApi', 'PlayerLeftEventArgs', 'PlayerSpawnedEventArgs', 'PlayerJoinedEventArgs',
  ]);

  DK.playbackSource = (name, mode, trigger) => {
    if (!['playback', 'plugin'].includes(mode)) throw Error('Unknown playback mode.');
    if (!Object.hasOwn(triggers, trigger)) throw Error('Unknown playback trigger.');
    if (reserved.has(name))
      throw Error('Choose a unique class name starting with a capital letter. Use letters, digits and underscores.');

    const plugin = mode === 'plugin';
    // Names such as Config and Version also exist on the LabAPI base class.
    const layer = 'global::DisplayKitDesigner.' + name;
    return {
      guide:
        '// C# 10+ for SCP:SL 15.0. Reference LabApi, Northwood.SCPSL, Mirror and UnityEngine\n' +
        '// Core, UIElements and TextRendering modules from the server.\n' +
        (plugin
          ? `// Build as a LabAPI plugin. In config.yml set enabled and trigger (Join, Spawn or Round).\n` +
            `// Default trigger: ${triggers[trigger]}. Install the compiled plugin DLL on the server.\n`
          : `// In your LabAPI plugin call ${name}.Play(player) on the main thread.\n` +
            `// Cancel with ${name}.Stop(player). Call ${name}.StopAll() in Disable().\n`) +
        '// AudioPath is metadata only. The host owns audio playback and cleanup.',
      imports: `using LabApi.Events.Arguments.PlayerEvents;
using LabApi.Events.Handlers;
using Player = LabApi.Features.Wrappers.Player;`,
      methods: `
    private static readonly System.Collections.Generic.Dictionary<Player, ${name}> Active = new();
    private int _createdFrame;
    private float _deadline;
    private float? _started;
    private Player _player = null!;

    // Main thread only. Calling Play twice replaces just this viewer's animation.
    public static void Play(Player player)
    {
        if (player == null || player.IsDestroyed || player.ReferenceHub.connectionToClient == null || !player.IsPlayer)
            return;
        Stop(player);
        var layer = new ${name}(player.ReferenceHub)
        {
            _player = player,
            _createdFrame = Time.frameCount,
            _deadline = Time.realtimeSinceStartup + 15f
        };
        Active.Add(player, layer);
        if (Active.Count == 1)
        {
            PlayerEvents.Left += OnLeft;
            ServerEvents.RoundRestarted += StopAll;
            ServerEvents.Shutdown += StopAll;
        }
        StaticUnityMethods.OnUpdate += layer.Tick;
    }

    private static void OnLeft(PlayerLeftEventArgs ev) => Stop(ev.Player);

    public static void Stop(Player player)
    {
        if (player == null || !Active.TryGetValue(player, out var layer)) return;
        Active.Remove(player);
        StaticUnityMethods.OnUpdate -= layer.Tick;
        if (Active.Count == 0)
        {
            PlayerEvents.Left -= OnLeft;
            ServerEvents.RoundRestarted -= StopAll;
            ServerEvents.Shutdown -= StopAll;
        }
        try { layer.Destroy(); }
        catch (System.Exception ex) { LabApi.Features.Console.Logger.Error(ex.ToString()); }
    }

    public static void StopAll()
    {
        foreach (var player in new System.Collections.Generic.List<Player>(Active.Keys))
            Stop(player);
    }

    private void Tick()
    {
        if (IsDestroyed) return;
        try
        {
            if (_viewer == null || _viewer.connectionToClient == null)
            {
                Stop(_player);
                return;
            }
            // DisplayKit flushes construction changes in LateUpdate.
            if (Time.frameCount == _createdFrame) return;
            float now = Time.realtimeSinceStartup;
            if (!Ready && now >= _deadline)
            {
                Stop(_player);
                LabApi.Features.Console.Logger.Warn("${name} timed out waiting for the client.");
                return;
            }
            if (!_spawned && _player.IsReady) SpawnTo(_viewer);
            if (!Ready) return;

            _started ??= now;
            float elapsed = now - _started.Value;
            Render(elapsed);
            if (elapsed >= Duration) Stop(_player);
        }
        catch (System.Exception ex)
        {
            Stop(_player);
            LabApi.Features.Console.Logger.Error(ex.ToString());
        }
    }
`,
      plugin: plugin
        ? `
public sealed class ${name}Config
{
    public enum PlaybackTrigger { Join, Spawn, Round }
    public bool Enabled { get; set; } = true;
    public PlaybackTrigger Trigger { get; set; } = PlaybackTrigger.${triggers[trigger]};
}

public sealed class ${name}Plugin : LabApi.Loader.Features.Plugins.Plugin<${name}Config>
{
    public override string Name => "${name}";
    public override string Description => "Plays a DisplayKit animation for each viewer.";
    public override string Author => "DisplayKit Designer";
    public override System.Version RequiredApiVersion => new(LabApi.Features.LabApiProperties.CompiledVersion);

    private System.Action? _unsubscribe;

    public override void Enable()
    {
        if (!Config.Enabled || _unsubscribe != null) return;
        switch (Config.Trigger)
        {
            case ${name}Config.PlaybackTrigger.Join:
                PlayerEvents.Joined += OnJoined;
                _unsubscribe = () => PlayerEvents.Joined -= OnJoined;
                break;
            case ${name}Config.PlaybackTrigger.Spawn:
                PlayerEvents.Spawned += OnSpawned;
                _unsubscribe = () => PlayerEvents.Spawned -= OnSpawned;
                break;
            case ${name}Config.PlaybackTrigger.Round:
                ServerEvents.RoundStarted += OnRoundStarted;
                _unsubscribe = () => ServerEvents.RoundStarted -= OnRoundStarted;
                break;
        }
    }

    public override void Disable()
    {
        _unsubscribe?.Invoke();
        _unsubscribe = null;
        ${layer}.StopAll();
    }

    private static void OnJoined(PlayerJoinedEventArgs ev) => ${layer}.Play(ev.Player);
    private static void OnSpawned(PlayerSpawnedEventArgs ev) => ${layer}.Play(ev.Player);
    private static void OnRoundStarted()
    {
        foreach (var player in Player.List) ${layer}.Play(player);
    }
}
`
        : '',
    };
  };
})();
