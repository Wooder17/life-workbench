param(
  [string]$Account = "",
  [int]$Days = 2,
  [int]$Max = 20,
  [int]$OnlyUnread = 0
)

$ErrorActionPreference = "Stop"
try {
  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
  $OutputEncoding = [Console]::OutputEncoding

  $outlookKey = "HKCU:\Software\Microsoft\Office\16.0\Outlook"
  $profiles = Get-ChildItem "$outlookKey\Profiles" -ErrorAction SilentlyContinue
  $defaultProfile = (Get-ItemProperty $outlookKey -ErrorAction SilentlyContinue).DefaultProfile
  if (-not $profiles -or -not $defaultProfile) {
    throw "Outlook desktop is not set up yet. Open Outlook, sign in to the configured mailbox, and let it finish syncing first."
  }

  $outlook = New-Object -ComObject Outlook.Application
  $ns = $outlook.GetNamespace("MAPI")

  $store = $null
  foreach ($acc in $ns.Accounts) {
    try {
      if ($acc.SmtpAddress -ieq $Account) { $store = $acc.DeliveryStore; break }
    } catch { }
  }
  if (-not $store) {
    foreach ($s in $ns.Stores) {
      try {
        if ($s.DisplayName -like "*$Account*") { $store = $s; break }
      } catch { }
    }
  }
  if (-not $store) {
    throw "Account $Account was not found in Outlook. Please sign in to this mailbox in Outlook desktop first."
  }

  $inbox = $store.GetDefaultFolder(6)
  $items = $inbox.Items
  try { $items.Sort("[ReceivedTime]", $true) } catch { }

  $cutoff = (Get-Date).AddDays(-$Days)
  $messages = New-Object System.Collections.ArrayList
  $count = 0

  for ($i = 1; $i -le $items.Count -and $count -lt $Max; $i++) {
    $item = $items.Item($i)
    try {
      $received = $item.ReceivedTime
      if ($received -lt $cutoff) { break }
      if ($OnlyUnread -eq 1 -and -not $item.UnRead) { continue }

      $subject = ""
      try { $subject = [string]$item.Subject } catch { }
      if ($subject.Length -gt 300) { $subject = $subject.Substring(0, 300) }

      $body = ""
      try { $body = [string]$item.Body } catch { }
      if ($body.Length -gt 5000) { $body = $body.Substring(0, 5000) }

      $fromName = ""
      try { $fromName = [string]$item.SenderName } catch { }
      $fromAddress = ""
      try { $fromAddress = [string]$item.SenderEmailAddress } catch { }

      $internetId = ""
      try { $internetId = [string]$item.InternetMessageID } catch { }

      [void]$messages.Add([pscustomobject]@{
        id = [string]$item.EntryID
        internetId = $internetId
        subject = $subject
        from = $fromName
        fromAddress = $fromAddress
        received = $received.ToString("o")
        unread = [bool]$item.UnRead
        body = $body
      })
      $count++
    } catch { }
  }

  $result = [pscustomobject]@{
    ok = $true
    account = $Account
    store = $store.DisplayName
    total = $items.Count
    count = $messages.Count
    messages = $messages
  }
  $result | ConvertTo-Json -Depth 5 -Compress
}
catch {
  $msg = $_.Exception.Message
  [pscustomobject]@{ ok = $false; error = $msg } | ConvertTo-Json -Compress
  exit 0
}
