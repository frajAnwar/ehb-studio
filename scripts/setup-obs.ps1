<#
.SYNOPSIS
  Creates or re-installs the "EHB.KR Kick Studio" OBS Scene Collection
  with all 1920x1080 Browser Sources and the EHB.KR Purple Wipe Stinger Transition.
#>

$ErrorActionPreference = 'Stop'

$RootDir = Split-Path -Parent $PSScriptRoot
$DataDir = Join-Path $RootDir 'data'
$ObsAssetsDir = Join-Path $RootDir 'obs-assets'
$StingerFile = Join-Path $ObsAssetsDir 'ehbkr-stinger.webm'
$SetupMarker = Join-Path $DataDir '.setup-done'

$ObsScenesDir = Join-Path $env:APPDATA 'obs-studio\basic\scenes'
$TargetCollectionFile = Join-Path $ObsScenesDir 'EHB_KR_Kick_Studio.json'
$CanvasUuid = '6c69626f-6273-4c00-9d88-c5136d61696e'

Write-Host ''
Write-Host '====================================================' -ForegroundColor Magenta
Write-Host '  EHB.KR — OBS STUDIO AUTO-SETUP' -ForegroundColor White
Write-Host '====================================================' -ForegroundColor Magenta

$obsRunning = Get-Process -Name 'obs64' -ErrorAction SilentlyContinue
if ($obsRunning) {
  Write-Host '[WARN] OBS Studio is currently running. Close OBS first if you want it to reload the new collection cleanly.' -ForegroundColor Yellow
}

if (!(Test-Path -LiteralPath $ObsScenesDir)) {
  New-Item -ItemType Directory -Path $ObsScenesDir -Force | Out-Null
}
if (!(Test-Path -LiteralPath $DataDir)) {
  New-Item -ItemType Directory -Path $DataDir -Force | Out-Null
}

function New-Uuid { [guid]::NewGuid().ToString() }

function New-BrowserSource($name, $url) {
  return [ordered]@{
    prev_ver = 553648131
    name = $name
    uuid = (New-Uuid)
    id = 'browser_source'
    versioned_id = 'browser_source'
    settings = [ordered]@{
      url = $url
      width = 1920
      height = 1080
      fps = 60
      fps_custom = $true
      shutdown = $true
      restart_when_active = $true
      reroute_audio = $false
    }
    mixers = 255
    sync = 0
    flags = 0
    volume = 1.0
    balance = 0.5
    enabled = $true
    muted = $false
    'push-to-mute' = $false
    'push-to-mute-delay' = 0
    'push-to-talk' = $false
    'push-to-talk-delay' = 0
    hotkeys = [ordered]@{}
    deinterlace_mode = 0
    deinterlace_field_order = 0
    monitoring_type = 0
    monitoring_enabled = $false
    private_settings = [ordered]@{}
  }
}

function New-SceneItem($idNum, $src) {
  return [ordered]@{
    name = $src.name
    source_uuid = $src.uuid
    visible = $true
    locked = $true
    rot = 0.0
    scale_ref = [ordered]@{ x = 1920.0; y = 1080.0 }
    align = 5
    bounds_type = 0
    bounds_align = 0
    bounds_crop = $false
    crop_left = 0
    crop_top = 0
    crop_right = 0
    crop_bottom = 0
    id = $idNum
    group_item_backup = $false
    pos = [ordered]@{ x = 0.0; y = 0.0 }
    pos_rel = [ordered]@{ x = -1.7777777910232544; y = -1.0 }
    scale = [ordered]@{ x = 1.0; y = 1.0 }
    scale_rel = [ordered]@{ x = 1.0; y = 1.0 }
    bounds = [ordered]@{ x = 0.0; y = 0.0 }
    bounds_rel = [ordered]@{ x = 0.0; y = 0.0 }
    scale_filter = 'disable'
    blend_method = 'default'
    blend_type = 'normal'
    show_transition = [ordered]@{ duration = 300 }
    hide_transition = [ordered]@{ duration = 300 }
    private_settings = [ordered]@{}
  }
}

function New-ObsScene($sceneName, $sourceList) {
  $items = @()
  $idCounter = 1
  foreach ($s in $sourceList) {
    $items += (New-SceneItem $idCounter $s)
    $idCounter++
  }
  return [ordered]@{
    prev_ver = 553648131
    name = $sceneName
    uuid = (New-Uuid)
    id = 'scene'
    versioned_id = 'scene'
    settings = [ordered]@{
      id_counter = $idCounter
      custom_size = $false
      items = $items
    }
    mixers = 0
    sync = 0
    flags = 0
    volume = 1.0
    balance = 0.5
    enabled = $true
    muted = $false
    'push-to-mute' = $false
    'push-to-mute-delay' = 0
    'push-to-talk' = $false
    'push-to-talk-delay' = 0
    hotkeys = [ordered]@{ 'OBSBasic.SelectScene' = @() }
    deinterlace_mode = 0
    deinterlace_field_order = 0
    monitoring_type = 0
    monitoring_enabled = $false
    canvas_uuid = $CanvasUuid
    private_settings = [ordered]@{}
  }
}

$srcStarting = New-BrowserSource 'EHB Overlay - Starting Soon' 'http://localhost:3850/overlays/starting-soon.html'
$srcInGame   = New-BrowserSource 'EHB Overlay - In-Game HUD' 'http://localhost:3850/overlays/ingame.html'
$srcChatting = New-BrowserSource 'EHB Overlay - Just Chatting' 'http://localhost:3850/overlays/just-chatting.html'
$srcBrb      = New-BrowserSource 'EHB Overlay - Be Right Back' 'http://localhost:3850/overlays/brb.html'
$srcEnding   = New-BrowserSource 'EHB Overlay - Stream Ending' 'http://localhost:3850/overlays/ending.html'
$srcAlerts   = New-BrowserSource 'EHB Overlay - Alerts & Goal' 'http://localhost:3850/overlays/alerts.html'

$scStarting = New-ObsScene 'EHB - Starting Soon' @($srcStarting)
$scInGame   = New-ObsScene 'EHB - In-Game' @($srcInGame, $srcAlerts)
$scChatting = New-ObsScene 'EHB - Just Chatting' @($srcChatting, $srcAlerts)
$scBrb      = New-ObsScene 'EHB - Be Right Back' @($srcBrb)
$scEnding   = New-ObsScene 'EHB - Stream Ending' @($srcEnding)

$stingerForwardPath = $StingerFile -replace '\\', '/'
$hasStinger = Test-Path -LiteralPath $StingerFile

$transitions = @()
if ($hasStinger) {
  $transitions += [ordered]@{
    name = 'EHB.KR Purple Wipe'
    id = 'obs_stinger_transition'
    settings = [ordered]@{
      path = $stingerForwardPath
      tp_type = 0
      transition_point = 450
      audio_monitoring = 0
      audio_fade_style = 0
      hw_decode = $true
    }
  }
}

$collection = [ordered]@{
  name = 'EHB.KR Kick Studio'
  DesktopAudioDevice1 = [ordered]@{
    prev_ver = 553648131
    name = 'Desktop Audio'
    uuid = (New-Uuid)
    id = 'wasapi_output_capture'
    versioned_id = 'wasapi_output_capture'
    settings = [ordered]@{ device_id = 'default' }
    mixers = 255
    sync = 0
    flags = 0
    volume = 1.0
    balance = 0.5
    enabled = $true
    muted = $false
    'push-to-mute' = $false
    'push-to-mute-delay' = 0
    'push-to-talk' = $false
    'push-to-talk-delay' = 0
    hotkeys = [ordered]@{}
    deinterlace_mode = 0
    deinterlace_field_order = 0
    monitoring_type = 0
    monitoring_enabled = $false
    private_settings = [ordered]@{}
  }
  AuxAudioDevice1 = [ordered]@{
    prev_ver = 553648131
    name = 'Mic/Aux'
    uuid = (New-Uuid)
    id = 'wasapi_input_capture'
    versioned_id = 'wasapi_input_capture'
    settings = [ordered]@{ device_id = 'default' }
    mixers = 255
    sync = 0
    flags = 0
    volume = 1.0
    balance = 0.5
    enabled = $true
    muted = $false
    'push-to-mute' = $false
    'push-to-mute-delay' = 0
    'push-to-talk' = $false
    'push-to-talk-delay' = 0
    hotkeys = [ordered]@{}
    deinterlace_mode = 0
    deinterlace_field_order = 0
    monitoring_type = 0
    monitoring_enabled = $false
    private_settings = [ordered]@{}
  }
  sources = @(
    $srcStarting, $srcInGame, $srcChatting, $srcBrb, $srcEnding, $srcAlerts,
    $scStarting, $scInGame, $scChatting, $scBrb, $scEnding
  )
  groups = @()
  scene_order = @(
    @{ name = 'EHB - Starting Soon' },
    @{ name = 'EHB - In-Game' },
    @{ name = 'EHB - Just Chatting' },
    @{ name = 'EHB - Be Right Back' },
    @{ name = 'EHB - Stream Ending' }
  )
  current_scene = 'EHB - Starting Soon'
  current_program_scene = 'EHB - Starting Soon'
  canvases = @()
  current_transition = if ($hasStinger) { 'EHB.KR Purple Wipe' } else { 'Fade' }
  transition_duration = 350
  transitions = $transitions
  quick_transitions = @(
    @{ name = 'Cut'; duration = 300; hotkeys = @(); id = 1; fade_to_black = $false },
    @{ name = 'Fade'; duration = 300; hotkeys = @(); id = 2; fade_to_black = $false }
  )
  saved_projectors = @()
  preview_locked = $false
  scaling_enabled = $false
  modules = [ordered]@{
    'scripts-tool' = @()
  }
  version = 2
}

$json = $collection | ConvertTo-Json -Depth 12
[System.IO.File]::WriteAllText($TargetCollectionFile, $json, [System.Text.UTF8Encoding]::new($false))

$marker = [ordered]@{
  installedAt = (Get-Date).ToString('o')
  collectionFile = $TargetCollectionFile
  stingerFile = $StingerFile
  stingerIncluded = $hasStinger
} | ConvertTo-Json -Depth 4
[System.IO.File]::WriteAllText($SetupMarker, $marker, [System.Text.UTF8Encoding]::new($false))

Write-Host "[OK] Created OBS Scene Collection: $TargetCollectionFile" -ForegroundColor Green
if ($hasStinger) {
  Write-Host "[OK] Pre-wired Stinger Transition: $StingerFile (cut @ 450ms)" -ForegroundColor Green
} else {
  Write-Host "[NOTE] Stinger file not found yet at $StingerFile — open http://localhost:3850/overlays/stinger.html -> 'Save Stinger for OBS Auto-Setup', then re-run setup!" -ForegroundColor Yellow
}
Write-Host ''
Write-Host 'Next in OBS Studio: Top menu -> Scene Collection -> EHB.KR Kick Studio' -ForegroundColor Cyan
Write-Host 'Then just add your Game Capture / Webcam sources into "EHB - In-Game" & "EHB - Just Chatting" BELOW the overlay layer!' -ForegroundColor Cyan
Write-Host ''
