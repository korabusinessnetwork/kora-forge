#requires -Version 5.1
# Prova do canal autenticado sobre a porta serial de uma VM Hyper-V efêmera. Precisa de
# administrador. Lê tudo de <Pasta>\plano.json, cria uma VM sem rede e sem disco, roda o cliente do
# host (canal-serial.mjs), grava <Pasta>\resultado.json e remove a VM e a imagem com a chave.
param([Parameter(Mandatory)][string]$Pasta)
$ErrorActionPreference = 'Stop'
$principal = [Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'Execute como administrador.'
}
$plano = Get-Content -LiteralPath (Join-Path $Pasta 'plano.json') -Raw | ConvertFrom-Json
$relatorio = Join-Path $Pasta 'resultado.json'
$consoleLog = Join-Path $Pasta 'console.log'
$clienteSaida = Join-Path $Pasta 'cliente.json'
if ((Test-Path -LiteralPath $relatorio) -or (Test-Path -LiteralPath $consoleLog) -or
    @(Get-VM -ErrorAction Stop | Where-Object { $_.Name -eq $plano.vmNome }).Count -ne 0) {
  throw 'Resultado ou VM do ciclo ja existe; nada sera sobrescrito.'
}
$vmId = $null
$consoleJob = $null
$resultado = [ordered]@{ vmConfig = $null; cliente = $null; erro = $null; limpeza = 'pendente'; console = 'pendente' }
try {
  $vm = New-VM -Name $plano.vmNome -Path $Pasta -Generation 2 -MemoryStartupBytes 1GB -NoVHD
  $vmId = $vm.Id
  Set-VM -VM $vm -CheckpointType Disabled -AutomaticStartAction Nothing -AutomaticStopAction TurnOff
  Set-VMProcessor -VM $vm -Count 1
  Set-VMMemory -VM $vm -DynamicMemoryEnabled $false -StartupBytes 1GB
  Get-VMNetworkAdapter -VM $vm | Remove-VMNetworkAdapter -ErrorAction Stop
  Set-VMComPort -VM $vm -Number 1 -Path "\\.\pipe\$($plano.pipeConsole)"
  Set-VMComPort -VM $vm -Number 2 -Path "\\.\pipe\$($plano.pipeCanal)"
  $dvd = Add-VMDvdDrive -VM $vm -Path $plano.isoSaida -Passthru
  Set-VMFirmware -VM $vm -EnableSecureBoot Off -FirstBootDevice $dvd
  $vm = Get-VM -Id $vmId
  $resultado.vmConfig = [ordered]@{
    vcpus = (Get-VMProcessor -VM $vm).Count
    memoriaDinamica = (Get-VMMemory -VM $vm).DynamicMemoryEnabled
    adaptadoresRede = @(Get-VMNetworkAdapter -VM $vm).Count
    discos = @(Get-VMHardDiskDrive -VM $vm).Count
  }
  if ($resultado.vmConfig.vcpus -ne 1 -or $resultado.vmConfig.adaptadoresRede -ne 0 -or $resultado.vmConfig.discos -ne 0) {
    throw 'Configuracao da VM inesperada.'
  }
  Start-VM -VM $vm
  $consoleJob = Start-Job -ArgumentList $plano.pipeConsole, $consoleLog -ScriptBlock {
    param($nomePipe, $caminhoLog)
    $pipe = New-Object System.IO.Pipes.NamedPipeClientStream('.', $nomePipe, [System.IO.Pipes.PipeDirection]::In)
    $arquivo = $null
    try {
      $pipe.Connect(120000)
      $arquivo = New-Object System.IO.FileStream($caminhoLog, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::Read)
      $buffer = New-Object byte[] 4096
      $total = 0
      while ($total -lt 262144) {
        $lidos = $pipe.Read($buffer, 0, [Math]::Min($buffer.Length, 262144 - $total))
        if ($lidos -eq 0) { break }
        $arquivo.Write($buffer, 0, $lidos)
        $arquivo.Flush()
        $total += $lidos
      }
    } finally {
      if ($arquivo) { $arquivo.Dispose() }
      $pipe.Dispose()
    }
  }
  $argumentos = @($plano.cliente, (Join-Path $Pasta 'plano.json'), $clienteSaida, $consoleLog)
  $processo = Start-Process -FilePath $plano.node -ArgumentList $argumentos -WorkingDirectory $plano.repo -NoNewWindow -PassThru
  if (-not $processo.WaitForExit(330000)) { Stop-Process -Id $processo.Id -Force; throw 'Cliente do host excedeu o prazo.' }
  if (-not (Test-Path -LiteralPath $clienteSaida)) { throw 'Cliente nao produziu resultado.' }
  $resultado.cliente = Get-Content -LiteralPath $clienteSaida -Raw | ConvertFrom-Json
} catch {
  $resultado.erro = $_.Exception.Message
} finally {
  try {
    if ($vmId) {
      $vm = Get-VM -Id $vmId -ErrorAction Stop
      if ($vm.Name -ne $plano.vmNome) { throw 'Nome da VM inesperado; limpeza cancelada.' }
      if ($vm.State -ne 'Off') { Stop-VM -VM $vm -TurnOff -Force -ErrorAction Stop }
      Remove-VM -VM $vm -Force -ErrorAction Stop
      if (@(Get-VM -ErrorAction Stop | Where-Object { $_.Id -eq $vmId }).Count -ne 0) { throw 'A VM continua registrada.' }
    }
    $resultado.limpeza = 'vm removida e ausencia verificada'
  } catch {
    $resultado.limpeza = $_.Exception.Message
  }
  if ($consoleJob) {
    if (-not (Wait-Job -Job $consoleJob -Timeout 10)) { Stop-Job -Job $consoleJob }
    Receive-Job -Job $consoleJob -ErrorAction SilentlyContinue | Out-Null
    $resultado.console = "estado=$($consoleJob.State)"
    Remove-Job -Job $consoleJob -Force
  }
  # A imagem carrega a chave do ciclo: sai do disco mesmo se a prova falhar.
  Remove-Item -LiteralPath $plano.isoSaida -Force -ErrorAction SilentlyContinue
  $resultado.isoRemovida = -not (Test-Path -LiteralPath $plano.isoSaida)
  $resultado | ConvertTo-Json -Compress -Depth 5 | Set-Content -LiteralPath $relatorio -Encoding UTF8
}
